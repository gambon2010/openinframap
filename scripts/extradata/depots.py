"""Fork: extra data (scripts/extra_data.py): what France's depots are made from
(schema/fork/depots.sql, docs/plans/archive/depots.md): the large warehouses of the ICPE register
(warehouses.py; Géorisques, the download georisques_icpe.py keeps) and the food sites the
Ministry of Agriculture approves, cold stores among them, each with its SIRET."""

from __future__ import annotations

import csv
import re
import unicodedata
from pathlib import Path
from typing import ClassVar

import psycopg2.extras

import netsafe

from .base import EXTRA_DIR, downloaded_on
from .france import FrenchSource
from .georisques_icpe import GeorisquesICPE
from .warehouses import SIRET_DIGITS, Warehouse, warehouses_in

# The sites approved for food of animal origin (European regulation 853/2004), a line
# each; updated every day.
FOOD_SITES = "https://fichiers-publics.agriculture.gouv.fr/dgal/ListesOfficielles/ETAB_AGR_853.txt"
APPROVAL, SIRET = "Numéro agrément/Approval number", "SIRET"
NAME = "Raison SOCIALE - Enseigne commerciale/Name"
ACTIVITIES = "Activités associées/Associated activities"
# Far fewer than the list has (13,800): the file changed.
FEWEST_FOOD_SITES = 5000

# A street number and the last word of its street, in a register's address: enough to
# tell two addresses of a commune apart, however each abbreviates the rest.
STREETS = "RUE|R|AVENUE|AV|AVE|BOULEVARD|BD|ROUTE|RTE|ALLEE|ALL|CHEMIN|CHE|IMPASSE|IMP|PLACE|PL|QUAI|COURS|VOIE"
NUMBERED_STREET = re.compile(
    rf"\b(\d{{1,4}}) (?:(?:BIS|TER|[A-D]) )?(?:{STREETS}) (?:.* )?(\w+)$"
)


class FrenchDepots(FrenchSource):
    """France's large warehouses (Géorisques) and approved food sites (DGAL)."""

    id = "fr-depots"
    name = "Large warehouses (Géorisques) and approved food sites (DGAL)"
    licence = "Licence Ouverte 2.0 (Etalab)"
    attribution = "Géorisques, Ministère de l'Agriculture (DGAL)"
    url = "https://www.georisques.gouv.fr"
    FOOD_FILE = EXTRA_DIR / "fr-dgal" / "food-sites.csv"

    CHOICES: ClassVar[dict[str, tuple[str, list[str]]]] = {
        "depots": ("Depots and warehouses, what they're used for", ["depots"]),
    }

    def offer(self, region: dict) -> list[tuple[str, str, str]]:
        if not self.involved(region):
            return []
        cost = (
            f"downloaded {downloaded_on(self.FOOD_FILE)}"
            if self.FOOD_FILE.exists()
            else "2 MB, with the classified installations' download"
        )
        return [("depots", self.CHOICES["depots"][0], cost)]

    def run(self, conn, cur, areas: list[str], only: list[str] | None = None) -> int:
        if only and not any(word in "depots" for word in only):
            return 0
        print("    warehouses and approved food sites")
        register = GeorisquesICPE()
        register.refresh = self.refresh
        warehouses = warehouses_in(register.sites(areas))
        food_sites = read_food_sites(self.download_food_sites())
        kept = self.replace_warehouses(cur, warehouses)
        self.replace_food_sites(cur, food_sites)
        conn.commit()
        print(f"      {kept} warehouses, {len(food_sites)} food sites", flush=True)
        return kept + len(food_sites)

    def download_food_sites(self) -> Path:
        """The list, kept (downloaded again with --refresh, once read without fault)."""
        if self.refresh or not self.FOOD_FILE.exists():
            content = netsafe.fetch(FOOD_SITES, user_agent=netsafe.GENERIC_USER_AGENT)
            if content is None:
                raise SystemExit(f"DGAL: the list is gone from {FOOD_SITES}.")
            self.FOOD_FILE.parent.mkdir(parents=True, exist_ok=True)
            part = self.FOOD_FILE.with_suffix(".part")
            part.write_bytes(content)
            read_food_sites(part)
            part.rename(self.FOOD_FILE)
        return self.FOOD_FILE

    def replace_warehouses(self, cur, warehouses: tuple[Warehouse, ...]) -> int:
        """The previous import's replaced by these, those inside the region."""
        cur.execute("DELETE FROM extra.warehouse WHERE source = %s", (self.id,))
        psycopg2.extras.execute_values(
            cur,
            """INSERT INTO extra.warehouse (source, aiot, siret, name, commune, insee, street_number,
                                            street_word, rubriques, volume, seveso, updated, geometry)
               SELECT s.source, s.aiot, s.siret::bigint, s.name, s.commune, s.insee, s.street_number,
                      s.street_word, s.rubriques, s.volume::bigint, s.seveso, s.updated::date, s.g
                 FROM (SELECT v.*, ST_Transform(ST_SetSRID(ST_MakePoint(lon, lat), 4326), 3857) AS g
                         FROM (VALUES %s) v (source, aiot, siret, name, commune, insee, street_number,
                                             street_word, rubriques, volume, seveso, updated, lon, lat)) s
                WHERE EXISTS (SELECT 1 FROM extra_region r WHERE ST_Intersects(r.geom, s.g))
               ON CONFLICT (aiot) DO NOTHING""",
            [(self.id, *warehouse_values(w)) for w in warehouses],
            page_size=max(1, len(warehouses)),
        )
        return cur.rowcount

    def replace_food_sites(self, cur, food_sites: list[tuple]) -> None:
        cur.execute("DELETE FROM extra.food_site WHERE source = %s", (self.id,))
        psycopg2.extras.execute_values(
            cur,
            """INSERT INTO extra.food_site (source, approval, siret, name, activities) VALUES %s
               ON CONFLICT (approval) DO NOTHING""",
            [(self.id, *site) for site in food_sites],
            page_size=5000,
        )


def warehouse_values(warehouse: Warehouse) -> tuple:
    """A warehouse as extra.warehouse's columns, then its longitude and latitude."""
    record = warehouse.record
    number, word = numbered_street(record)
    return (
        int(warehouse.aiot),
        warehouse.siret,
        warehouse.name,
        warehouse.commune,
        record.get("codeInsee"),
        number,
        word,
        list(warehouse.rubriques),
        warehouse.volume,
        warehouse.seveso,
        warehouse.updated,
        warehouse.lon,
        warehouse.lat,
    )


def numbered_street(record: dict) -> tuple[str | None, str | None]:
    """The street number and the street's last word, in the first of a record's address
    lines that has them."""
    for line in ("adresse1", "adresse2", "adresse3"):
        found = NUMBERED_STREET.search(plain(record.get(line) or ""))
        if found:
            return found[1], found[2]
    return None, None


def plain(text: str) -> str:
    """In capitals, without accents or punctuation, as SIRENE writes its addresses."""
    letters = unicodedata.normalize("NFD", text.upper()).encode("ascii", "ignore")
    return " ".join(re.findall(r"[A-Z0-9]+", letters.decode()))


def read_food_sites(path: Path) -> list[tuple[str, int, str, str]]:
    """The list's approval numbers, SIRETs, names and activities ("0(CS);I(CP)"), those
    with a SIRET; stops when the file no longer has them."""
    with path.open(encoding="utf-8", newline="") as file:
        rows = csv.DictReader(file)
        if not {APPROVAL, SIRET, NAME, ACTIVITIES} <= set(rows.fieldnames or ()):
            raise SystemExit("DGAL's list of food sites changed: its columns differ.")
        found = [
            (row[APPROVAL], int(row[SIRET]), row[NAME].strip(), row[ACTIVITIES])
            for row in rows
            if re.fullmatch(rf"\d{{{SIRET_DIGITS}}}", row[SIRET] or "")
        ]
    if len(found) < FEWEST_FOOD_SITES:
        raise SystemExit(f"DGAL's list of food sites changed: {len(found)} read.")
    return found
