"""Fork: extra data (scripts/extra_data.py): France's radio sites, from the ANFR's
installations over 5 W (data.gouv.fr, monthly): each support (a mast, a roof, a
water tower) with what its transmitters are for (services), its operators, height,
kind and address; the map draws them (Tegola's extra_radio_site) and the search
finds them by their ANFR numbers, operators and services (web-backend
search/radio.py). Radio networks are where repeaters are (PMR, TETRA): their own
service. Amateur radio isn't in it (licensed apart)."""

from __future__ import annotations

import csv
import io
import zipfile
from collections.abc import Iterable, Iterator
from pathlib import Path
from typing import ClassVar

import psycopg2.extras

import netsafe

from .base import EXTRA_DIR, downloaded_on
from .france import FrenchSource

# What a support's transmitters are for, by their systems' names (SUP_EMETTEUR's
# EMR_LB_SYSTEME), the most telling first: a support is drawn as its first.
SERVICES: list[tuple[str, tuple[str, ...]]] = [
    (
        "radio_network",
        (
            "PMR",
            "TETRA",
            "TETRAPOL",
            "LTE 700 P",
            "LTE 2600 P",
            "RMU-POCSAG",
            "COM TER",
        ),
    ),
    (
        "broadcast",
        ("FM", "RDF DVB-T", "RDF T-DAB", "RDF AM", "RDF TV-AN", "5G Broadcast Expe"),
    ),
    ("railway", ("GSM R",)),
    ("maritime", ("COM MAR", "AIS", "AIS/GPS")),
    ("aviation", ("COM AERTER", "COM AER", "VOR-C", "DME", "ADS-B", "GONIO")),
    ("radar", ("RDR", "RDR MTO", "RDR PFL", "RDR COT")),
    ("satellite", ("SAT", "SAT NGEO", "SAT GEO", "GPS", "GPS D")),
    (
        "link",
        ("FH", "FH ABI", "TROPO", "TELEM", "TELECD", "TELECD/TELEM", "TELEM/TELECD"),
    ),
]
# Systems by their names' start: mobile networks and the radio links' local loops.
SERVICE_PREFIXES: list[tuple[str, tuple[str, ...]]] = [
    ("link", ("BLR",)),
    ("mobile", ("GSM", "UMTS", "LTE", "5G NR")),
]
SERVICE_ORDER = [name for name, _ in SERVICES] + ["mobile", "other"]

# The tables in the two files, and the columns read.
SUPPORTS, STATIONS, TRANSMITTERS = (
    "SUP_SUPPORT.txt",
    "SUP_STATION.txt",
    "SUP_EMETTEUR.txt",
)
OPERATORS, NATURES = "SUP_EXPLOITANT.txt", "SUP_NATURE.txt"


class AnfrRadioSites(FrenchSource):
    """The ANFR's radio sites in France (installations over 5 W)."""

    id = "fr-anfr"
    name = "ANFR: radio sites and their transmitters (installations over 5 W)"
    licence = "Licence Ouverte 2.0 (Etalab)"
    attribution = "ANFR (Agence nationale des fréquences)"
    url = "https://www.data.gouv.fr/datasets/donnees-sur-les-installations-radioelectriques-de-plus-de-5-watts-1/"
    DATASET = "https://www.data.gouv.fr/api/1/datasets/donnees-sur-les-installations-radioelectriques-de-plus-de-5-watts-1/"
    # Its two files: the supports, antennas and transmitters; the reference tables.
    DATA, REFERENCE = "Tables supports", "Tables de référence"
    FOLDER = EXTRA_DIR / "fr-anfr"

    CHOICES: ClassVar[dict[str, tuple[str, list[str]]]] = {
        "radio": ("Radio sites, their repeaters and transmitters (ANFR)", ["radio"]),
    }

    def offer(self, region: dict) -> list[tuple[str, str, str]]:
        if not self.involved(region):
            return []
        saved = self.FOLDER / "data.zip"
        cost = (
            f"downloaded {downloaded_on(saved)}"
            if saved.exists()
            else "65 MB, once for all of France"
        )
        return [("radio", self.CHOICES["radio"][0], cost)]

    def run(self, conn, cur, areas: list[str], only: list[str] | None = None) -> int:
        if only and not any(word in "radio" for word in only):
            return 0
        print("    radio sites (ANFR)")
        data, reference = self.download()
        sites = list(radio_sites(*read_tables(data, reference)))
        cur.execute(
            """CREATE TEMP TABLE IF NOT EXISTS extra_radio_in (support integer, stations text[], nature text,
                   height real, address text, insee text, services text[], systems text[], operators text[],
                   lon double precision, lat double precision)"""
        )
        cur.execute("TRUNCATE extra_radio_in")
        psycopg2.extras.execute_values(
            cur, "INSERT INTO extra_radio_in VALUES %s", sites, page_size=5000
        )
        cur.execute("DELETE FROM extra.radio_site WHERE source = %s", (self.id,))
        cur.execute(
            """INSERT INTO extra.radio_site (source, support, stations, nature, height, address, insee,
                   service, services, systems, operators, geometry)
               SELECT %s, support, stations, nature, height, address, insee, services[1], services, systems,
                      operators, g
                 FROM (SELECT *, ST_Transform(ST_SetSRID(ST_MakePoint(lon, lat), 4326), 3857) AS g
                         FROM extra_radio_in) s
                -- A support with no transmitter listed carries nothing: not a radio site.
                WHERE cardinality(services) > 0
                  AND EXISTS (SELECT 1 FROM extra_region r WHERE ST_Intersects(r.geom, s.g))""",
            (self.id,),
        )
        kept = cur.rowcount
        conn.commit()
        print(f"      {kept} radio sites in the region (of {len(sites)})", flush=True)
        return kept

    def download(self) -> tuple[Path, Path]:
        """The two files, the latest month's (kept, downloaded again with --refresh)."""
        self.FOLDER.mkdir(parents=True, exist_ok=True)
        data, reference = self.FOLDER / "data.zip", self.FOLDER / "reference.zip"
        if self.refresh:
            data.unlink(missing_ok=True)
            reference.unlink(missing_ok=True)
        if not (data.exists() and reference.exists()):
            urls = self.latest_urls()
            netsafe.fetch_file(urls[self.DATA], data)
            netsafe.fetch_file(urls[self.REFERENCE], reference)
        return data, reference

    def latest_urls(self) -> dict[str, str]:
        """The latest month's file of each kind (the dataset lists them newest first)."""
        response = netsafe.safely(
            lambda: netsafe.checked(self.http.get(self.DATASET)), self.DATASET
        )
        found: dict[str, str] = {}
        for resource in response.json()["resources"]:
            for kind in (self.DATA, self.REFERENCE):
                if resource["title"].startswith(kind) and kind not in found:
                    found[kind] = resource["url"]
        return found


def read_tables(
    data: Path, reference: Path
) -> tuple[list[dict], list[dict], list[dict], dict, dict]:
    """The supports, stations and transmitters; the operators' and natures' names."""
    with zipfile.ZipFile(data) as zipped:
        supports = table(zipped, SUPPORTS)
        stations = table(zipped, STATIONS)
        transmitters = table(zipped, TRANSMITTERS)
    with zipfile.ZipFile(reference) as zipped:
        operators = {
            row["ADM_ID"]: row["ADM_LB_NOM"] for row in table(zipped, OPERATORS)
        }
        natures = {row["NAT_ID"]: row["NAT_LB_NOM"] for row in table(zipped, NATURES)}
    return supports, stations, transmitters, operators, natures


def table(zipped: zipfile.ZipFile, name: str) -> list[dict]:
    """A table's rows (semicolons; the reference tables in UTF-8, the others in
    Latin-1)."""
    raw = zipped.read(name)
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        text = raw.decode("latin-1")
    return list(csv.DictReader(io.StringIO(text), delimiter=";"))


def radio_sites(
    supports: list[dict],
    stations: list[dict],
    transmitters: list[dict],
    operators: dict,
    natures: dict,
) -> Iterator[tuple]:
    """A row per support for the import (the file lists a support once per station on
    it: 44 on some masts): its number, its stations' numbers, nature, height, address,
    services (the most telling first), systems and operators of all its stations,
    position."""
    systems_of: dict[str, set[str]] = {}
    for transmitter in transmitters:
        systems_of.setdefault(transmitter["STA_NM_ANFR"], set()).add(
            transmitter["EMR_LB_SYSTEME"].strip()
        )
    operator_of = {s["STA_NM_ANFR"]: operators.get(s["ADM_ID"], "") for s in stations}
    for rows in stations_by_support(supports).values():
        first = rows[0]
        numbers = sorted({row["STA_NM_ANFR"] for row in rows})
        systems = sorted(
            {s for station in numbers for s in systems_of.get(station, set()) if s}
        )
        names = sorted(
            {operator_of[station] for station in numbers if operator_of.get(station)}
        )
        yield (
            int(first["SUP_ID"]),
            numbers,
            natures.get(first["NAT_ID"]) or None,
            number(first["SUP_NM_HAUT"]),
            address(first),
            first["COM_CD_INSEE"] or None,
            services(systems),
            systems,
            names,
            *degrees(first),
        )


def stations_by_support(supports: list[dict]) -> dict[str, list[dict]]:
    """The support file's rows grouped by support (a row per station on it)."""
    grouped: dict[str, list[dict]] = {}
    for row in supports:
        grouped.setdefault(row["SUP_ID"], []).append(row)
    return grouped


def services(systems: Iterable[str]) -> list[str]:
    """What transmitters of these systems are for, the most telling first
    (SERVICE_ORDER); "other" for systems none names (receivers, experiments)."""
    found = {service_of(system) for system in systems}
    return [service for service in SERVICE_ORDER if service in found]


def service_of(system: str) -> str:
    for service, names in SERVICES:
        if system in names:
            return service
    for service, starts in SERVICE_PREFIXES:
        if system.startswith(starts):
            return service
    return "other"


def degrees(support: dict) -> tuple[float, float]:
    """A support's longitude and latitude in degrees (the file gives degrees, minutes,
    seconds and a hemisphere)."""

    def one(d: str, m: str, s: str, hemisphere: str) -> float:
        value = float(d) + float(m) / 60 + float(s.replace(",", ".")) / 3600
        return -value if hemisphere in ("S", "W") else value

    lat = one(
        support["COR_NB_DG_LAT"],
        support["COR_NB_MN_LAT"],
        support["COR_NB_SC_LAT"],
        support["COR_CD_NS_LAT"],
    )
    lon = one(
        support["COR_NB_DG_LON"],
        support["COR_NB_MN_LON"],
        support["COR_NB_SC_LON"],
        support["COR_CD_EW_LON"],
    )
    return lon, lat


def number(text: str) -> float | None:
    try:
        return float(text.replace(",", "."))
    except ValueError:
        return None


def address(support: dict) -> str | None:
    """Its place and address lines, as given ("La Range", "12 rue X")."""
    parts = [
        support.get(key, "").strip()
        for key in ("ADR_LB_LIEU", "ADR_LB_ADD1", "ADR_LB_ADD2", "ADR_LB_ADD3")
    ]
    return ", ".join(p for p in parts if p) or None
