"""Fork: extra data (scripts/extra_data.py): the mandates read from INPI's register's stock
(downloaded by inpi_rne.py) into a CSV file: each of the zip's JSON files read straight
from it, in parallel, and only the companies' current mandates and the sole traders kept
(a few hundred bytes of each company's record)."""

from __future__ import annotations

import csv
import json
import os
import re
import zipfile
from collections.abc import Iterator
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from .inpi_rne_load import SOLE_TRADER

# The record kinds with officers: companies, and farms run as companies (a GAEC).
COMPANY_KINDS = ("personneMorale", "exploitation")
# A sole trader's record: the person is the business.
SOLE_TRADER_KIND = "personnePhysique"
# INPI's word for a person who didn't ask INSEE to keep their name unpublished.
PUBLISHED = "O"
# Files read at once: each worker holds one file's JSON (38 MB, a few hundred MB as
# Python objects).
WORKERS = max(1, min(8, (os.cpu_count() or 2) - 1))

# A record without its date of update: older than any other of its company's.
NEVER_UPDATED = "1970-01-01T00:00:00Z"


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
    for kind in (*COMPANY_KINDS, SOLE_TRADER_KIND):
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
    trader = sole_trader(record["formality"], content.get(SOLE_TRADER_KIND, {}))
    if trader:
        yield (int(siren), SOLE_TRADER, *trader)


def sole_trader(formality: dict, business: dict) -> tuple | None:
    """A sole trader's own values after the role (COLUMNS); None if not one, or if they
    asked for their name not to be published."""
    owner = business.get("identite", {}).get("entrepreneur")
    if not owner or formality.get("diffusionINSEE") != PUBLISHED:
        return None
    return person_mandate({"individu": owner})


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
