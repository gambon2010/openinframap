#!/usr/bin/env python3
"""
Fork: the public documents of France's large warehouses (Géorisques: inspection reports,
the prefect's orders), as text, to read what each is used for (docs/plans/archive/depots.md,
step 2). What they say goes by hand into schema/fork/depot-findings.sql; the map needs
none of this.

    uv run --project scripts scripts/depot_documents.py
    uv run --project scripts scripts/depot_documents.py --whole NUMBER...

The latest document of each site, the sites whose company's activity says nothing first;
--whole reads all those of the sites given (their ICPE numbers), when the latest didn't tell.

A file per site in data/downloads/extra/fr-icpe-documents/; a site already there is
skipped, so a run stopped goes on where it was. The PDFs aren't kept (about 20 GB). Two in
three are scans, or text no program can read: read by OCR (Tesseract, with French letters
downloaded once). Needs pdftotext, pdftoppm and tesseract on this computer, and SIRENE
imported (the companies' activities).
"""

from __future__ import annotations

import argparse
import gzip
import json
import os
import re
import subprocess
import tempfile
import threading
import time
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import asdict, dataclass
from pathlib import Path
from urllib.parse import urlsplit

import psycopg2

import netsafe
from data_folders import EXTRA_DIR
from database import DEFAULT_URL
from extradata.warehouses import TELLING_ACTIVITY, Warehouse, read_warehouses

FOLDER = EXTRA_DIR / "fr-icpe-documents"
LETTERS_DIR = EXTRA_DIR / "tesseract"
FRENCH_LETTERS = "https://github.com/tesseract-ocr/tessdata_fast/raw/main/fra.traineddata"  # fmt: skip

# What Géorisques answers for a document it lists but has lost.
LOST = (*netsafe.MISSING, 500)
# What a web page starts with: Géorisques sends its maintenance page in place of the
# documents, as if all was well.
WEB_PAGE = re.compile(rb"\s*<(?:!doctype html|html)", re.IGNORECASE)
# Between two requests to Géorisques (seconds), one at a time: at about 100 a minute it
# stopped answering this computer after a quarter of an hour.
PAUSE = 10.0
READERS = max(1, min(12, (os.cpu_count() or 2) - 2))
# A document's pages read by OCR: what the site is comes first, its rules after.
OCR_PAGES = 25
OCR_DPI = 200
# A program stuck on a broken PDF (seconds).
READING_LIMIT = 300
# Words every such document has: fewer found, its text is scrambled or missing.
ITS_WORDS = re.compile(r"\b(entrepôt|stockage|exploitant|rubrique|arrêté)", re.IGNORECASE)  # fmt: skip
FEWEST_WORDS = 5


@dataclass
class Document:
    """A document of a site: where it is, and once read, its text."""

    url: str
    date: str
    kind: str
    name: str
    read_by: str = ""  # "text", "ocr" or "nothing"
    text: str = ""


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db-url", default=DEFAULT_URL)
    parser.add_argument("--whole", nargs="+", metavar="NUMBER", default=[])
    args = parser.parse_args()
    FOLDER.mkdir(parents=True, exist_ok=True)
    fetch_french_letters()
    whole = bool(args.whole)
    if whole:
        left = [w for w in read_warehouses() if w.aiot in args.whole]
    else:
        ordered = in_reading_order(sites_with_no_telling_activity(args.db_url))
        left = [w for w in ordered if not file_of(w.aiot).exists()]
    print(f"{len(left)} sites to read", flush=True)
    with ThreadPoolExecutor(READERS) as pool:
        jobs = [pool.submit(read_site, w, whole) for w in left]
        try:
            for done, job in enumerate(as_completed(jobs), 1):
                job.result()
                if done % 50 == 0 or done == len(jobs):
                    print(f"{time.strftime('%H:%M')} {done}/{len(jobs)}", flush=True)
        except netsafe.ConnectionLost:
            pool.shutdown(wait=False, cancel_futures=True)
            raise


def fetch_french_letters() -> None:
    LETTERS_DIR.mkdir(parents=True, exist_ok=True)
    netsafe.fetch_file(
        FRENCH_LETTERS,
        LETTERS_DIR / "fra.traineddata",
    )


def sites_with_no_telling_activity(db_url: str) -> set[str]:
    """The warehouses whose company's activity doesn't say what they hold."""
    with psycopg2.connect(db_url) as connection, connection.cursor() as cursor:
        cursor.execute(
            "SELECT siret FROM extra.company WHERE siret = ANY(%s) AND activity ~ %s",
            ([w.siret for w in read_warehouses() if w.siret], TELLING_ACTIVITY),
        )
        telling = {siret for (siret,) in cursor.fetchall()}
    return {w.aiot for w in read_warehouses() if w.siret not in telling}


def in_reading_order(first: set[str]) -> list[Warehouse]:
    """The sites of `first` before the others, the largest first."""
    return sorted(
        read_warehouses(), key=lambda w: (w.aiot not in first, -(w.volume or 0))
    )


def file_of(aiot: str) -> Path:
    return FOLDER / f"{aiot}.json.gz"


def read_site(warehouse: Warehouse, whole: bool) -> None:
    """The site's documents (the latest only, unless `whole`) read and kept, the file made
    in one go."""
    documents = documents_of(warehouse.record)
    if not whole:
        documents = documents[:1]
    read = [read_document(document) for document in documents]
    path = file_of(warehouse.aiot)
    part = path.with_suffix(".part")
    with gzip.open(part, "wt", encoding="utf-8") as out:
        json.dump([asdict(document) for document in read], out, ensure_ascii=False)
    part.rename(path)


def documents_of(record: dict) -> list[Document]:
    """A site's published documents, the newest first."""
    return sorted(listed(record), key=lambda document: document.date, reverse=True)


def listed(record: dict) -> Iterator[Document]:
    for inspection in record.get("inspections") or []:
        file = inspection.get("fichierInspection") or {}
        if file.get("urlFichier"):
            yield document_of(file, inspection.get("dateInspection"))
    for file in record.get("documentsHorsInspection") or []:
        if file.get("urlFichier"):
            yield document_of(file, file.get("dateFichier"))


def document_of(file: dict, date: str | None) -> Document:
    return Document(
        url=file["urlFichier"],
        date=date or "",
        kind=file.get("typeFichier") or "",
        name=file.get("nomFichier") or "",
    )


# One request at a time, whatever the readers.
asking = threading.Lock()


def read_document(document: Document) -> Document:
    """The document with its text. Stops the run at a web page: kept, it would pass for a
    document that says nothing."""
    with asking:
        content = netsafe.fetch(document.url, missing=LOST)
        time.sleep(PAUSE)
    if content and WEB_PAGE.match(content):
        raise netsafe.ServerStopped(urlsplit(document.url).netloc)
    with tempfile.TemporaryDirectory() as folder:
        pdf = Path(folder) / "document.pdf"
        pdf.write_bytes(content or b"")
        document.read_by, document.text = text_of(pdf)
    return document


def text_of(pdf: Path) -> tuple[str, str]:
    """How a PDF was read, and its text: its own when it makes sense, else by OCR."""
    if pdf.read_bytes()[:5] != b"%PDF-":
        return "nothing", ""
    own = output_of(["pdftotext", "-layout", str(pdf), "-"])
    if len(ITS_WORDS.findall(own)) >= FEWEST_WORDS:
        return "text", own
    seen = text_by_ocr(pdf)
    return ("ocr", seen) if seen.strip() else ("nothing", "")


def text_by_ocr(pdf: Path) -> str:
    pages = pdf.with_name("page")
    dpi, last = str(OCR_DPI), str(OCR_PAGES)
    output_of(["pdftoppm", "-r", dpi, "-l", last, "-gray", "-png", str(pdf), str(pages)])  # fmt: skip
    letters = ["--tessdata-dir", str(LETTERS_DIR), "-l", "fra"]
    return "\n".join(
        output_of(["tesseract", str(image), "-", *letters])
        for image in sorted(pdf.parent.glob("page*.png"))
    )


def output_of(command: list[str]) -> str:
    """What a program writes; nothing when it's stuck. Its failures are the PDF's (a
    broken one): whatever it could read is used."""
    # Tesseract's own threads slow each other down with a reader per core.
    one_thread = {**os.environ, "OMP_THREAD_LIMIT": "1"}
    try:
        done = subprocess.run(
            command, capture_output=True, timeout=READING_LIMIT, env=one_thread
        )
    except subprocess.TimeoutExpired:
        return ""
    return done.stdout.decode("utf-8", "replace")


if __name__ == "__main__":
    netsafe.run_until_connected(main)
