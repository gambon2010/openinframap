"""Fork: extra data (scripts/extra_data.py): France's health and social places, from the
FINESS register (Agence du Numérique en Santé): two files a month, the places and what
each does. Kept: those open, of the kinds the map shows (finess_words.py)."""

from __future__ import annotations

import gzip
from collections.abc import Iterable, Iterator
from pathlib import Path
from typing import Any, ClassVar

import ijson  # type: ignore[import-untyped]

import netsafe

from .base import EXTRA_DIR, downloaded_on
from .finess_words import CATEGORIES, PUBLICS, SHELTER_TYPES, WOMEN, WOMEN_PUBLICS
from .france import FrenchSource
from .official_places import LAMBERT_93, WGS84, OfficialPlace, replace_places

# Far fewer than the register has (about 50,000 of these kinds): the files changed.
FEWEST = 30_000
OPEN = "A"
# An address's use: the place's own (others: where its post goes).
OWN_ADDRESS = "03"
# How sure the register's position is of the address, from which it's the right one.
SURE = 0.8
# A capacity's unit (places; others count homes) and its state: installed over authorised.
PLACES_UNIT = "02"
INSTALLED = "09"
STREET_WORDS = {"R": "rue", "AV": "avenue", "BD": "boulevard", "PL": "place", "RTE": "route",
                "CHE": "chemin", "IMP": "impasse", "ALL": "allée", "SQ": "square", "QU": "quai"}  # fmt: skip


class Finess(FrenchSource):
    """The FINESS register's places the map shows."""

    id = "fr-finess"
    name = "FINESS: French health and social places"
    licence = "Licence Ouverte 2.0 (Etalab)"
    attribution = "FINESS (Agence du Numérique en Santé)"
    url = "https://www.data.gouv.fr/datasets/finess-structures"
    DATASETS = "https://www.data.gouv.fr/api/1/datasets/"
    # Its data.gouv.fr dataset, by the name its file is kept under.
    FILES: ClassVar[dict[str, str]] = {
        "places": "69fb10fd3d405934d1077e01",
        "activities": "69faffb8789b9dc5135058b1",
    }
    FOLDER = EXTRA_DIR / "fr-finess"

    CHOICES: ClassVar[dict[str, tuple[str, list[str]]]] = {
        "health": ("Health places and shelters (FINESS)", ["health"]),
    }

    def offer(self, region: dict) -> list[tuple[str, str, str]]:
        if not self.involved(region):
            return []
        kept = self.kept("places")
        cost = (
            f"downloaded {downloaded_on(kept)}"
            if kept.exists()
            else "115 MB, once for all of France"
        )
        return [("health", self.CHOICES["health"][0], cost)]

    def run(self, conn, cur, areas: list[str], only: list[str] | None = None) -> int:
        if only and not any(word in "health" for word in only):
            return 0
        print("    health places and shelters (FINESS)")
        self.FOLDER.mkdir(parents=True, exist_ok=True)
        for name in self.FILES:
            if self.refresh:
                self.kept(name).unlink(missing_ok=True)
            if not self.kept(name).exists():
                netsafe.fetch_file(self.latest(name), self.kept(name))
        places = read_places(
            self.kept("places"), read_activities(self.kept("activities"))
        )
        if len(places) < FEWEST:
            raise SystemExit(f"The FINESS files changed: {len(places)} places read.")
        kept = replace_places(cur, self.id, places)
        conn.commit()
        print(f"      {kept} places in the region (of {len(places)})", flush=True)
        return kept

    def kept(self, name: str) -> Path:
        return self.FOLDER / f"{name}.json.gz"

    def latest(self, name: str) -> str:
        """The address of the last month's file."""
        address = f"{self.DATASETS}{self.FILES[name]}/"
        response = netsafe.safely(
            lambda: netsafe.checked(self.http.get(address)), address
        )
        monthly = [r for r in response.json()["resources"] if "mensuel" in r["title"]]
        return max(monthly, key=lambda r: r["title"])["url"]


def read_activities(path: Path) -> dict[str, list[dict]]:
    """What each place does now, by its number."""
    found = {}
    for company in entries(path):
        for place in company["ege"] or []:
            found[place["numFinessEge"]] = [
                activity
                for activity in place["activitesExercees"]
                if activity["caracteristiquesGeneriques"]["etatObjet"] == OPEN
            ]
    return found


def read_places(path: Path, activities: dict[str, list[dict]]) -> list[OfficialPlace]:
    """The open places of the map's kinds, with who they're for."""
    found = []
    for company in entries(path):
        about = company["informationsGeneralesPMEJ"]
        for place in company["ege"]:
            if (
                place["etatObjet"] == OPEN
                and place["categorieentiteGeographiqueExercice"] in CATEGORIES
            ):
                number = place["informationsGeneralesEGE"]["numFinessEge"]
                read = official_place(place, about, activities.get(number, []))
                if read:
                    found.append(read)
    return found


def entries(path: Path) -> Iterator[dict[str, Any]]:
    """A file's companies one by one: whole, it takes several GB of memory."""
    with gzip.open(path, "rb") as file:
        yield from ijson.items(file, "pmej.item")


def official_place(
    place: dict, company: dict, activities: list[dict]
) -> OfficialPlace | None:
    """A place's row; None without a position."""
    about = place["informationsGeneralesEGE"]
    code = place["categorieentiteGeographiqueExercice"]
    kind, category = CATEGORIES[code]
    address: dict = next(
        (a for a in place["adresse"] or [] if a["usageAdresse"] == OWN_ADDRESS), {}
    )
    position = position_of(address.get("coordonneesGeographique") or {})
    if position is None:
        return None
    x, y, srid, exact = position
    return OfficialPlace(
        number=about["numFinessEge"],
        kind=kind,
        name=about["nomEgeLong"] or about["nomEgeCourt"],
        x=x,
        y=y,
        srid=srid,
        exact=exact,
        siren=company["siren"],
        siret=about["siret"],
        phone=phone_of(place),
        address=address_line(address),
        postcode=address.get("codePostal"),
        town=address.get("ligneAcheminement"),
        opened=about["dateOuverture"],
        details={
            "category": category,
            "operator": company["denominationLonguePmSmsse"]
            or company["denominationPm"],
            **who_its_for(code, activities),
        },
    )


def position_of(given: dict) -> tuple[float, float, int, bool] | None:
    """Its x, y, their system, and whether it's the address's, to the number."""
    if given.get("directionLatitude"):
        numbered = (given["cleInInteropBAN"] or "").count("_") >= 2
        exact = numbered and float(given["scoreBAN"] or 0) >= SURE
        return (
            float(given["directionLongitude"]),
            float(given["directionLatitude"]),
            WGS84,
            exact,
        )
    if given.get("coordonneeX"):
        # The older ones, not matched to an address.
        return (
            float(given["coordonneeX"]),
            float(given["coordonneeY"]),
            LAMBERT_93,
            False,
        )
    return None


def phone_of(place: dict) -> str | None:
    numbers = (
        (contact["telecom"] or {}).get("telephone")
        for contact in place["contact"] or []
    )
    return next((number for number in numbers if number), None)


def address_line(address: dict) -> str | None:
    """ "12 rue de la Gare": the line as given, else what it's in pieces."""
    street = address.get("typeVoie")
    pieces = (
        address.get("numeroVoie"),
        address.get("complementVoie"),
        STREET_WORDS.get(street, street) if street else None,
        address.get("libelleVoie"),
    )
    written = address.get("ligneQuatre") or " ".join(piece for piece in pieces if piece)
    return written or address.get("lieuDit")


def who_its_for(code: str, activities: list[dict]) -> dict:
    """The publics, the ages and the number of places its activities say, and a shelter's
    types; what isn't said left out."""
    publics = sorted({public for public in map(public_of, activities) if public})
    told = {
        "publics": [PUBLICS[public] for public in publics if public in PUBLICS],
        "ages": ages_of(activities),
        "places": sum(places_of(activity) for activity in activities),
        "types": shelter_types(code, publics),
    }
    return {key: value for key, value in told.items() if value}


def specifics(activity: dict) -> dict:
    return activity["nature"]["caracteristiquesSpecifiques"] or {}


def public_of(activity: dict) -> str | None:
    kinds = (
        value
        for key, value in specifics(activity).items()
        if key.startswith("typeActivite")
    )
    return next((kind.get("public") for kind in kinds if kind), None)


def ages_of(activities: Iterable[dict]) -> list[int] | None:
    """From the youngest to the oldest taken in."""
    spans = [
        (int(about["ageMinAutorise"] or 0), int(about["ageMaxAutorise"]))
        for about in map(specifics, activities)
        if about.get("ageMaxAutorise")
    ]
    return (
        [min(low for low, _ in spans), max(high for _, high in spans)]
        if spans
        else None
    )


def places_of(activity: dict) -> int:
    """An activity's places: those installed, else those authorised."""
    counted = {
        capacity["statutCapacite"]: int(capacity["nombre"] or 0)
        for capacity in activity["capacite"] or []
        if capacity["uniteMesureCapacite"] == PLACES_UNIT
    }
    return counted.get(INSTALLED) or max(counted.values(), default=0)


def shelter_types(code: str, publics: Iterable[str]) -> list[str]:
    """What the key files it under: its category's type, and women when it's for them."""
    if code not in SHELTER_TYPES:
        return []
    for_women = any(public in WOMEN_PUBLICS for public in publics)
    return [SHELTER_TYPES[code], *([WOMEN] if for_women else [])]
