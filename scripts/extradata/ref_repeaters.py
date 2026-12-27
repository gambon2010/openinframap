"""Fork: extra data (scripts/extra_data.py): France's amateur radio repeaters and
beacons, from the list of the REF (Réseau des émetteurs français, r-e-f.org), the only one
that places them all: OpenStreetMap has a few dozen, and the ANFR doesn't publish them.
The list is one web page with a table, a row per band and mode; the map marks each
place once (extra.repeater_site), with what stands there. The person in charge of each,
also in the table, is left out."""

from __future__ import annotations

import json
import re
from collections.abc import Iterable
from html.parser import HTMLParser
from pathlib import Path
from typing import ClassVar

import psycopg2.extras

import netsafe

from .base import EXTRA_DIR, downloaded_on
from .france import FrenchSource

# The table's columns read, by the page's own headings.
CALLSIGN, STATION, TOWN, STATE = "indicatif", "station", "commune", "état"
LOCATOR, ALTITUDE, BAND = "Locator", "altitude", "bande"
OUT, IN, TONE, MODE, POWER = "émission", "réception", "ctccs", "mode", "puissance"
COLUMNS = (CALLSIGN, STATION, TOWN, STATE, LOCATOR, ALTITUDE, BAND, OUT, IN, TONE, MODE, POWER)  # fmt: skip
BEACON = "balise"
# The states of one on the air; the others are stopped, paused, planned or not said.
ON_THE_AIR = ("Actif", "Test", "Temp")
# Far fewer than the list has (1,632): the page changed.
FEWEST = 500

# A locator (Maidenhead), a pair of characters at a time: 20 by 10 degrees, then each
# pair divides the last ("JN38OI12AB": about 30 by 20 metres).
LOCATOR_FORM = re.compile(r"^[A-R]{2}[0-9]{2}(?:[A-X]{2}(?:[0-9]{2}(?:[A-X]{2})?)?)?$")
WORLD_SQUARE = (20.0, 10.0)
LETTERS, DIGITS = 24, 10


class AmateurRepeaters(FrenchSource):
    """The REF's amateur radio repeaters and beacons."""

    id = "fr-ref-repeaters"
    name = "REF: amateur radio repeaters and beacons"
    licence = "REF"
    attribution = "REF (Réseau des émetteurs français)"
    url = "https://www.r-e-f.org/index.php?option=com_content&view=article&id=1279&Itemid=492"
    PAGE = EXTRA_DIR / "fr-ref-repeaters" / "list.html"

    CHOICES: ClassVar[dict[str, tuple[str, list[str]]]] = {
        "repeaters": ("Amateur radio repeaters (REF)", ["repeaters"]),
    }

    def offer(self, region: dict) -> list[tuple[str, str, str]]:
        if not self.involved(region):
            return []
        cost = (
            f"downloaded {downloaded_on(self.PAGE)}"
            if self.PAGE.exists()
            else "2 MB, once for all of France"
        )
        return [("repeaters", self.CHOICES["repeaters"][0], cost)]

    def run(self, conn, cur, areas: list[str], only: list[str] | None = None) -> int:
        if only and not any(word in "repeaters" for word in only):
            return 0
        print("    amateur repeaters (REF)")
        sites = repeater_sites(table_rows(self.download().read_text("utf-8")))
        cur.execute("DELETE FROM extra.repeater_site WHERE source = %s", (self.id,))
        psycopg2.extras.execute_values(
            cur,
            """INSERT INTO extra.repeater_site (source, locator, town, altitude, callsigns, active,
                                                repeaters, geometry)
               SELECT s.source, s.locator, s.town, s.altitude::integer, s.callsigns, s.active,
                      s.repeaters::jsonb, s.g
                 FROM (SELECT v.*, ST_Transform(ST_SetSRID(ST_MakePoint(lon, lat), 4326), 3857) AS g
                         FROM (VALUES %s) v (source, locator, town, altitude, callsigns, active,
                                             repeaters, lon, lat)) s
                WHERE EXISTS (SELECT 1 FROM extra_region r WHERE ST_Intersects(r.geom, s.g))""",
            [(self.id, *site) for site in sites],
            page_size=len(sites),
        )
        kept = cur.rowcount
        conn.commit()
        print(f"      {kept} places in the region (of {len(sites)})", flush=True)
        return kept

    def download(self) -> Path:
        """The page, kept (downloaded again with --refresh, the last one kept until then)."""
        if self.refresh or not self.PAGE.exists():
            self.PAGE.parent.mkdir(parents=True, exist_ok=True)
            response = netsafe.safely(
                lambda: netsafe.checked(self.http.get(self.url)), self.url
            )
            # Read before it's kept: a page without the list doesn't replace the last one.
            table_rows(response.text)
            self.PAGE.write_text(response.text, "utf-8")
        return self.PAGE


class Tables(HTMLParser):
    """A page's table rows, as their cells' texts."""

    def __init__(self) -> None:
        super().__init__()
        self.rows: list[list[str]] = []
        self.in_cell = False

    def handle_starttag(self, tag: str, attrs: list) -> None:
        if tag == "tr":
            self.rows.append([])
        self.in_cell = tag in ("td", "th") or (self.in_cell and tag != "tr")
        if tag in ("td", "th") and self.rows:
            self.rows[-1].append("")

    def handle_endtag(self, tag: str) -> None:
        if tag in ("td", "th", "tr"):
            self.in_cell = False

    def handle_data(self, data: str) -> None:
        if self.in_cell and self.rows and self.rows[-1]:
            self.rows[-1][-1] += data


def table_rows(page: str) -> list[dict[str, str]]:
    """The list's rows by their headings; stops when the page no longer has them."""
    tables = Tables()
    tables.feed(page)
    rows = [[" ".join(cell.split()) for cell in row] for row in tables.rows]
    headings = next((row for row in rows if set(COLUMNS) <= set(row)), None)
    if headings is None:
        raise SystemExit("The REF's page of repeaters changed: its table isn't found.")
    after = rows[rows.index(headings) + 1 :]
    found = [dict(zip(headings, row)) for row in after if len(row) >= len(headings)]
    if len(found) < FEWEST:
        raise SystemExit(f"The REF's page of repeaters changed: {len(found)} read.")
    return found


def repeater_sites(rows: Iterable[dict[str, str]]) -> list[tuple]:
    """A row per place for the import: its locator, town, altitude, callsigns, whether
    one is on the air, what stands there (those on the air first) and its position."""
    by_place: dict[str, list[dict[str, str]]] = {}
    for row in rows:
        if row[CALLSIGN] and LOCATOR_FORM.match(row[LOCATOR].upper()):
            by_place.setdefault(row[LOCATOR].upper(), []).append(row)
    return [site(locator, there) for locator, there in by_place.items()]


def site(locator: str, rows: list[dict[str, str]]) -> tuple:
    rows = sorted(rows, key=lambda row: (row[STATE] not in ON_THE_AIR, row[CALLSIGN]))
    altitude = number(rows[0][ALTITUDE])
    return (
        locator,
        rows[0][TOWN].title() or None,
        round(altitude) if altitude is not None else None,
        list(dict.fromkeys(row[CALLSIGN] for row in rows)),
        rows[0][STATE] in ON_THE_AIR,
        json.dumps([repeater(row) for row in rows], ensure_ascii=False),
        *degrees(locator),
    )


def repeater(row: dict[str, str]) -> dict:
    """One repeater or beacon, what isn't said left out."""
    told = {
        "callsign": row[CALLSIGN],
        "beacon": row[STATION] == BEACON or None,
        "active": row[STATE] in ON_THE_AIR,
        "band": row[BAND],
        "out": number(row[OUT]),
        "in": number(row[IN]),
        "tone": number(row[TONE]),
        "mode": row[MODE],
        "power": number(row[POWER]),
    }
    return {key: value for key, value in told.items() if value not in (None, "")}


def number(text: str) -> float | None:
    """ "1 267,0000 MHz" as 1267.0; None when there's none."""
    found = re.match(r"-?[\d ]+(?:,\d+)?", text)
    if not found or not re.search(r"\d", found[0]):
        return None
    return float(found[0].replace(" ", "").replace(",", "."))


def degrees(locator: str) -> tuple[float, float]:
    """The middle of a locator's square: longitude, latitude."""
    width, height = WORLD_SQUARE
    west, south = -180.0, -90.0
    for at in range(0, len(locator), 2):
        if at:
            parts = LETTERS if locator[at].isalpha() else DIGITS
            width, height = width / parts, height / parts
        west += place_in_alphabet(locator[at]) * width
        south += place_in_alphabet(locator[at + 1]) * height
    return west + width / 2, south + height / 2


def place_in_alphabet(character: str) -> int:
    """A digit's value, or a letter's place (A: 0)."""
    return int(character) if character.isdigit() else ord(character) - ord("A")
