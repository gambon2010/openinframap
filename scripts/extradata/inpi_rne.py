"""Fork: extra data (scripts/extra_data.py): the people and companies running France's
companies, from INPI's national business register (RNE;
docs/plans/archive/company-officers.md).

INPI publishes the register's stock as one zip of JSON files on an FTP server (a login
from data.inpi.fr, kept in data/local/inpi-login.txt): 5,470 files of 5,000 companies,
177 GB unzipped. Each file is read straight from the zip, in parallel, and only the
companies' current mandates kept (a few hundred bytes of each company's file): one CSV
file, loaded by one COPY. The roles' labels come from the Annuaire des entreprises (the
State's company directory, its search-infra repository, MIT). The annual accounts' stock
is downloaded beside it and kept for later, not imported (the owner's wish).
"""

from __future__ import annotations

import csv
import json
import os
import re
import zipfile
from collections.abc import Iterator
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import ClassVar

import psycopg2.extras

import data_folders
import netsafe

from .base import EXTRA_DIR, downloaded_on
from .france import FrenchSource

SERVER = "ftp://www.inpi.net/"
LOGIN_FILE = data_folders.LOCAL_DIR / "inpi-login.txt"
# The stocks on the server, newest by the date in their name
# ("stock_RNE_formalites_NIVEAU1_20260304_1400.zip").
OFFICERS_STOCK = re.compile(r"^stock_RNE_formalites_.*\.zip$")
ACCOUNTS_STOCK = re.compile(r"^stock_RNE_comptes_annuels_.*\.zip$")
ROLES = "https://raw.githubusercontent.com/annuaire-entreprises-data-gouv-fr/search-infra/main/helpers/labels/roles_dirigeants.json"
# The record kinds with officers: companies, and farms run as companies (a GAEC). A
# sole trader's (personnePhysique) is the person SIRENE already names.
COMPANY_KINDS = ("personneMorale", "exploitation")
# Files read at once: each worker holds one file's JSON (38 MB, a few hundred MB as
# Python objects).
WORKERS = max(1, min(8, (os.cpu_count() or 2) - 1))

COLUMNS = [
    "siren",
    "role",
    "since",
    "last_name",
    "used_name",
    "first_names",
    "born",
    "home_commune",
    "home_postcode",
    "home_town",
    "officer_siren",
    "officer_name",
]
# A record without its date of update: older than any other of its company's.
NEVER_UPDATED = "1970-01-01T00:00:00Z"
# Made after loading (faster than kept up to date row by row); dropped before.
OFFICER_INDEXES = [
    "CREATE INDEX extra_company_officer_siren ON extra.company_officer (siren)",
    "CREATE INDEX extra_company_officer_officer ON extra.company_officer (officer_siren)",
    """CREATE INDEX extra_company_officer_words ON extra.company_officer
           USING gin (extra.officer_words(last_name, used_name, first_names))""",
]
INDEX_NAMES = (
    "extra.extra_company_officer_siren, extra.extra_company_officer_officer, "
    "extra.extra_company_officer_words"
)


class InpiOfficers(FrenchSource):
    """The people and companies running France's companies (INPI's RNE)."""

    id = "fr-inpi-rne"
    name = "RNE: the officers of France's companies (INPI)"
    licence = "Licence Ouverte (INPI)"
    attribution = "INPI (Registre national des entreprises)"
    url = "https://data.inpi.fr/"
    FOLDER = EXTRA_DIR / "fr-inpi-rne"

    CHOICES: ClassVar[dict[str, tuple[str, list[str]]]] = {
        "officers": (
            "Companies' officers: managers, presidents, directors (INPI's register)",
            ["officers"],
        ),
    }

    def offer(self, region: dict) -> list[tuple[str, str, str]]:
        if not self.involved(region):
            return []
        kept = newest(self.FOLDER, OFFICERS_STOCK)
        if kept:
            cost = f"downloaded {downloaded_on(kept)}"
        elif LOGIN_FILE.exists():
            cost = "15 GB, and 4 GB of annual accounts kept for later"
        else:
            cost = f"needs a data.inpi.fr login in {LOGIN_FILE}"
        return [
            (
                "officers",
                self.CHOICES["officers"][0],
                f"{cost}; about 3 GB in the database for all of France",
            )
        ]

    def run(self, conn, cur, areas: list[str], only: list[str] | None = None) -> int:
        if only and not any(word in "officers" for word in only):
            return 0
        print(f"    companies' officers (INPI), {len(areas)} département(s)")
        stock = self.download()
        import_roles(conn, cur)
        csv_path = self.FOLDER / "officers.csv"
        try:
            kept = write_officers(stock, csv_path, areas)
            print(f"      {kept} mandates", flush=True)
            load_officers(conn, cur, csv_path, self.id)
        finally:
            csv_path.unlink(missing_ok=True)  # made again from the zip
        cur.execute("SELECT count(*) FROM extra.company_officer")
        return cur.fetchone()[0]

    def download(self) -> Path:
        """The newest officers' stock (kept; the server's newest again with
        --refresh) and the annual accounts' beside it; the officers' zip."""
        self.FOLDER.mkdir(parents=True, exist_ok=True)
        kept = newest(self.FOLDER, OFFICERS_STOCK)
        if kept and not self.refresh:
            print(f"      the download of {downloaded_on(kept)}")
            return kept
        login = read_login()
        names = [Path(name).name for name in netsafe.list_ftp_folder(SERVER, login)]
        stocks = {}
        for pattern in (OFFICERS_STOCK, ACCOUNTS_STOCK):
            name = newest_name(names, pattern)
            if name is None:
                raise SystemExit(
                    f"INPI: no file like “{pattern.pattern}” on {SERVER} (the server "
                    "changed: update scripts/extradata/inpi_rne.py)."
                )
            print(f"      {name}", flush=True)
            netsafe.fetch_ftp_file(SERVER + name, self.FOLDER / name, login)
            stocks[pattern] = self.FOLDER / name
        return stocks[OFFICERS_STOCK]


def read_login() -> tuple[str, str]:
    """INPI's FTP login (data.inpi.fr → "Accès au serveur SFTP – Entreprises"), from
    data/local/inpi-login.txt: "user=..." and "password=..." lines."""
    if not LOGIN_FILE.exists():
        raise SystemExit(
            f"INPI: no login in {LOGIN_FILE}. Ask for the register's access on "
            "data.inpi.fr (Accès au serveur SFTP – Entreprises), then write its user "
            "and password there as user=... and password=... lines."
        )
    values = dict(
        line.split("=", 1)
        for line in LOGIN_FILE.read_text().splitlines()
        if "=" in line
    )
    return values["user"].strip(), values["password"].strip()


def newest(folder: Path, pattern: re.Pattern[str]) -> Path | None:
    """The newest complete file in the folder whose name matches, if any."""
    name = newest_name([path.name for path in folder.iterdir()], pattern)
    return folder / name if name else None


def newest_name(names: list[str], pattern: re.Pattern[str]) -> str | None:
    """The newest of the names matching (their dates sort as text), if any."""
    matching = sorted(name for name in names if pattern.match(name))
    return matching[-1] if matching else None


def import_roles(conn, cur) -> None:
    """The roles' codes and labels, replacing those there."""
    data = netsafe.fetch(ROLES)
    if data is None:
        raise SystemExit(f"INPI: the roles' labels are gone from {ROLES}.")
    cur.execute("TRUNCATE extra.officer_role")
    psycopg2.extras.execute_values(
        cur, "INSERT INTO extra.officer_role VALUES %s", list(json.loads(data).items())
    )
    conn.commit()


# --- Reading the stock ------------------------------------------------------------


def write_officers(stock: Path, csv_path: Path, areas: list[str]) -> int:
    """The current mandates of the areas' companies into a CSV file (COLUMNS, then
    the company's record's date); how many."""
    with zipfile.ZipFile(stock) as archive:
        members = [name for name in archive.namelist() if name.endswith(".json")]
    written = 0
    with (
        csv_path.open("w", newline="") as out,
        ProcessPoolExecutor(WORKERS, initializer=open_stock, initargs=(stock,)) as pool,
    ):
        writer = csv.writer(out)
        for done, rows in enumerate(
            pool.map(officers_in_member, members, [areas] * len(members)), 1
        ):
            writer.writerows(rows)
            written += len(rows)
            if done % 250 == 0 or done == len(members):
                print(f"      {done}/{len(members)} files read", flush=True)
    return written


# Each worker's own handle on the zip (opened once, not per file).
worker_stock: zipfile.ZipFile | None = None


def open_stock(stock: Path) -> None:
    global worker_stock
    worker_stock = zipfile.ZipFile(stock)


def officers_in_member(member: str, areas: list[str]) -> list[tuple]:
    """One of the stock's files: its companies' mandates, as CSV rows."""
    assert worker_stock is not None, "open_stock runs first (the pool's initializer)"
    rows: list[tuple] = []
    for record in json.loads(worker_stock.read(member)):
        if not in_areas(record, areas):
            continue
        filed = record.get("updatedAt") or NEVER_UPDATED
        rows.extend((*row, filed) for row in officers_of(record))
    return rows


def in_areas(record: dict, areas: list[str]) -> bool:
    """Whether the company's address is in one of the départements ("67", "2A", "974")."""
    commune = company_commune(record["formality"].get("content", {}))
    if not commune:
        return False
    return commune[:2] in areas or commune[:3] in areas


def company_commune(content: dict) -> str | None:
    """The INSEE code of the commune the company is registered in."""
    for kind in COMPANY_KINDS:
        if kind in content:
            address = content[kind].get("adresseEntreprise", {}).get("adresse", {})
            return address.get("codeInseeCommune")
    return None


def officers_of(record: dict) -> Iterator[tuple]:
    """A company's record's current mandates (COLUMNS' values)."""
    siren = record["formality"]["siren"]
    content = record["formality"].get("content", {})
    for kind in COMPANY_KINDS:
        powers = content.get(kind, {}).get("composition", {}).get("pouvoirs", [])
        for power in powers:
            # Only current mandates are in the stock; "actif" is absent on many.
            if power.get("actif") is False:
                continue
            row = person_mandate(power) or company_mandate(power)
            role = power.get("roleEntreprise")
            if row and role:
                yield (int(siren), role, *row)


def person_mandate(power: dict) -> tuple | None:
    """A person's mandate's values after the role (COLUMNS), or None if not a person."""
    person = power.get("individu", {}).get("descriptionPersonne")
    if not person or not person.get("nom"):
        return None
    home = power["individu"].get("adresseDomicile", {})
    return (
        day(person.get("dateEffetRoleDeclarant")),
        person["nom"],
        person.get("nomUsage") or None,
        " ".join(person.get("prenoms") or []) or None,
        month_of_birth(person.get("dateDeNaissance")),
        home.get("codeInseeCommune"),
        home.get("codePostal"),
        home.get("commune"),
        None,
        None,
    )


def company_mandate(power: dict) -> tuple | None:
    """A company's mandate's values after the role, or None if not a company."""
    company = power.get("entreprise")
    if not company:
        return None
    siren = company.get("siren")
    if not (siren and re.fullmatch(r"\d{9}", siren)):
        siren = None  # a foreign company: its name only
    name = company.get("denomination")
    if not (siren or name):
        return None
    return (None, None, None, None, None, None, None, None, siren and int(siren), name)


def day(date: str | None) -> str | None:
    """ "2019-05-01", or None for anything else (the COPY would stop on it)."""
    if date and re.match(r"^\d{4}-\d{2}-\d{2}$", date):
        return date
    return None


def month_of_birth(date: str | None) -> str | None:
    """ "1964-03" (the register's form; never the day, should one be there)."""
    if date and re.match(r"^\d{4}-\d{2}", date):
        return date[:7]
    return None


# --- Loading --------------------------------------------------------------------


def load_officers(conn, cur, csv_path: Path, source_id: str) -> None:
    """The CSV file into extra.company_officer, replacing what was there (only this
    source fills it), its indexes made again after. A company filed twice in the stock
    (a few in ten thousand) keeps its latest record's mandates."""
    cur.execute(
        f"""CREATE TEMP TABLE officer_load AS
            SELECT {", ".join(COLUMNS)}, now() AS updated
              FROM extra.company_officer WITH NO DATA"""
    )
    with csv_path.open("rb") as f:
        cur.copy_expert(
            f"COPY officer_load ({', '.join(COLUMNS)}, updated) FROM STDIN WITH (FORMAT csv)",
            f,
        )
    cur.execute(f"DROP INDEX IF EXISTS {INDEX_NAMES}")
    cur.execute("TRUNCATE extra.company_officer")
    cur.execute(
        f"""INSERT INTO extra.company_officer (source, {", ".join(COLUMNS)})
            SELECT %s, {", ".join("o." + column for column in COLUMNS)}
              FROM officer_load o
              JOIN (SELECT siren, max(updated) AS updated FROM officer_load GROUP BY siren) latest
                   USING (siren, updated)""",
        (source_id,),
    )
    cur.execute("DROP TABLE officer_load")
    conn.commit()
    print("      loaded; indexing", flush=True)
    for index in OFFICER_INDEXES:
        cur.execute(index)
    cur.execute("ANALYZE extra.company_officer")
    conn.commit()
