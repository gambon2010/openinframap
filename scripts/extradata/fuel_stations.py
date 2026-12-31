"""Fork: extra data (scripts/extra_data.py): France's fuel stations, from the Ministry of
the Economy's list of fuel prices (prix-carburants.gouv.fr; a station selling over 500 m³
a year has to be on it). The prices are left out; it gives no name nor brand."""

from __future__ import annotations

import xml.etree.ElementTree as ElementTree
import zipfile
from collections.abc import Iterator
from itertools import groupby
from typing import ClassVar

import netsafe

from .base import EXTRA_DIR, downloaded_on
from .france import FrenchSource
from .official_places import OfficialPlace, replace_places

# Far fewer than the list has (9,846): the file changed.
FEWEST = 5000
# The list's positions are degrees times this.
DEGREE = 100_000
# Fewer decimals than this and a position is only good to a hundred metres.
EXACT_DECIMALS = 4
DAYS = ("Mo", "Tu", "We", "Th", "Fr", "Sa", "Su")
MOTORWAY = "A"


class FuelStations(FrenchSource):
    """The Ministry of the Economy's fuel stations."""

    id = "fr-fuel"
    name = "French fuel stations (prix-carburants.gouv.fr)"
    licence = "Licence Ouverte 2.0 (Etalab)"
    attribution = "Ministère de l'Économie (prix-carburants.gouv.fr)"
    url = "https://www.prix-carburants.gouv.fr/rubrique/opendata/"
    LIST = "https://donnees.roulez-eco.fr/opendata/instantane"
    FILE = EXTRA_DIR / "fr-fuel" / "stations.zip"

    CHOICES: ClassVar[dict[str, tuple[str, list[str]]]] = {
        "fuel": ("Fuel stations' details (Ministry of the Economy)", ["fuel"]),
    }

    def offer(self, region: dict) -> list[tuple[str, str, str]]:
        if not self.involved(region):
            return []
        cost = (
            f"downloaded {downloaded_on(self.FILE)}"
            if self.FILE.exists()
            else "1 MB, once for all of France"
        )
        return [("fuel", self.CHOICES["fuel"][0], cost)]

    def run(self, conn, cur, areas: list[str], only: list[str] | None = None) -> int:
        if only and not any(word in "fuel" for word in only):
            return 0
        print("    fuel stations (Ministry of the Economy)")
        if self.refresh:
            self.FILE.unlink(missing_ok=True)
        self.FILE.parent.mkdir(parents=True, exist_ok=True)
        netsafe.fetch_file(self.LIST, self.FILE)
        with zipfile.ZipFile(self.FILE) as archive:
            stations = list(read_stations(archive.read(archive.namelist()[0])))
        if len(stations) < FEWEST:
            raise SystemExit(
                f"The list of fuel stations changed: {len(stations)} read."
            )
        kept = replace_places(cur, self.id, stations)
        conn.commit()
        print(f"      {kept} stations in the region (of {len(stations)})", flush=True)
        return kept


def read_stations(xml: bytes) -> Iterator[OfficialPlace]:
    """The list's stations; those without a position left out."""
    for station in ElementTree.fromstring(xml):
        latitude, longitude = station.get("latitude"), station.get("longitude")
        if not latitude or not longitude or float(latitude) == 0:
            continue
        yield OfficialPlace(
            number=station.attrib["id"],
            kind="fuel",
            x=float(longitude) / DEGREE,
            y=float(latitude) / DEGREE,
            address=tidy(station.findtext("adresse")),
            postcode=station.get("cp"),
            town=tidy(station.findtext("ville")),
            exact=decimals(latitude) >= EXACT_DECIMALS
            and decimals(longitude) >= EXACT_DECIMALS,
            details=details_of(station),
        )


def tidy(text: str | None) -> str | None:
    return " ".join((text or "").split()) or None


# How many digits a degree's hundred thousandth has.
DEGREE_DIGITS = len(str(DEGREE)) - 1


def decimals(scaled: str) -> int:
    """How many decimals a position is given to: "4676500" (46.765) 3."""
    whole = str(round(float(scaled)))
    return DEGREE_DIGITS - (len(whole) - len(whole.rstrip("0")))


def details_of(station: ElementTree.Element) -> dict:
    """What it sells and does, what isn't said left out."""
    hours = station.find("horaires")
    told = {
        "fuels": sorted({price.attrib["nom"] for price in station.iter("prix")}),
        "services": sorted(
            {service.text for service in station.iter("service") if service.text}
        ),
        "day_and_night": hours is not None and hours.get("automate-24-24") == "1",
        "opening_hours": opening_hours(hours) if hours is not None else None,
        "motorway": station.get("pop") == MOTORWAY,
    }
    return {key: value for key, value in told.items() if value}


def opening_hours(hours: ElementTree.Element) -> str | None:
    """The shop's hours, as OpenStreetMap writes them ("Mo-Fr 08:00-19:00; Su off"); None
    when no day has any."""
    days = [day_hours(day) for day in hours.iter("jour")]
    if len(days) != len(DAYS) or not any(
        open_at not in (None, "off") for open_at in days
    ):
        return None
    runs = []
    for open_at, run in groupby(zip(DAYS, days), key=lambda day: day[1]):
        names = [name for name, _ in run]
        if open_at:
            runs.append(
                f"{names[0]}{'-' + names[-1] if len(names) > 1 else ''} {open_at}"
            )
    return "; ".join(runs)


def day_hours(day: ElementTree.Element) -> str | None:
    """A day's hours, "off" when it's closed, None when they aren't said (or say nothing:
    from one hour to the same)."""
    spans = [
        f"{span.attrib['ouverture'].replace('.', ':')}-{span.attrib['fermeture'].replace('.', ':')}"
        for span in day.iter("horaire")
        if span.get("ouverture") and span.get("ouverture") != span.get("fermeture")
    ]
    if spans:
        return ",".join(spans)
    return "off" if day.get("ferme") == "1" else None
