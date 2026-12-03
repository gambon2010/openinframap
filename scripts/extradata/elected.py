"""Fork: extra data (scripts/extra_data.py): France's elected officials, from the
Ministry of the Interior's national register of elected officials (Répertoire national
des élus, data.gouv.fr, refreshed quarterly; docs/plans/elected-officials.md): who holds
which mandate (mayors, municipal, community, departmental and regional councillors,
deputies, senators...), for the search box and the communes' cards.

One CSV file per kind of mandate, each with its own columns (KINDS says which place a
mandate); the files' addresses read from the dataset's listing, so a quarterly refresh
needs no change here. The mandates of the region's départements, and those with no
place in France (MEPs, the French abroad's), are loaded by one COPY.
"""

from __future__ import annotations

import csv
import io
import re
from dataclasses import dataclass
from pathlib import Path
from typing import ClassVar

import netsafe

from .base import EXTRA_DIR, downloaded_on
from .france import FrenchSource

DATASET = "https://www.data.gouv.fr/api/1/datasets/5c34c4d1634f4173183a64f1/"
# A file's kind is the end of its title: "elus-conseillers-municipaux-cm.csv" is "cm".
KIND_IN_TITLE = re.compile(r"-([a-z]+)\.csv$")


@dataclass(frozen=True)
class Kind:
    """Which columns of a kind's file place its mandates, each the first not empty of
    its list: the commune it's in, the area it's for (code and name), its département
    (or collectivity: COLLECTIVITY)."""

    commune: tuple[str, ...] = ()
    area_code: tuple[str, ...] = ()
    area_name: tuple[str, ...] = ()
    department: tuple[str, ...] = ()


# The kinds read, and how. Not the mayors' file ("mai"): it repeats the municipal
# councillors' file's "Maire" rows, office's date included (checked 2026-12-03: 34,845
# in each, all alike), and would find each mayor twice.
DEPARTMENT = "Code du département"
COLLECTIVITY = "Code de la collectivité à statut particulier"
COLLECTIVITY_NAME = "Libellé de la collectivité à statut particulier"
KINDS = {
    "cm": Kind(
        commune=("Code de la commune",),
        area_code=("Code de la commune",),
        area_name=("Libellé de la commune",),
        department=(DEPARTMENT, COLLECTIVITY),
    ),
    "ca": Kind(
        commune=("Code de la commune",),
        area_name=("Libellé du secteur",),
        department=(DEPARTMENT,),
    ),
    "epci": Kind(
        commune=("Code de la commune de rattachement",),
        area_code=("N° SIREN",),
        area_name=("Libellé de l'EPCI",),
        department=(DEPARTMENT, COLLECTIVITY),
    ),
    "cd": Kind(
        area_code=("Code du canton",),
        area_name=("Libellé du canton",),
        department=(DEPARTMENT,),
    ),
    "cr": Kind(
        area_code=("Code de la région",),
        area_name=("Libellé de la région",),
        department=("Code de la section départementale",),
    ),
    "ma": Kind(
        area_code=(COLLECTIVITY,),
        area_name=(COLLECTIVITY_NAME,),
        department=(DEPARTMENT, COLLECTIVITY),
    ),
    "dep": Kind(
        area_code=("Code de la circonscription législative",),
        area_name=("Libellé de la circonscription législative",),
        department=(DEPARTMENT, COLLECTIVITY),
    ),
    "sen": Kind(
        area_code=(DEPARTMENT, COLLECTIVITY),
        area_name=("Libellé du département", COLLECTIVITY_NAME),
        department=(DEPARTMENT, COLLECTIVITY),
    ),
    "rpe": Kind(),
    "consfde": Kind(
        area_code=("Code de la circonscription consulaire",),
        area_name=("Libellé de la circonscription consulaire",),
    ),
    "afe": Kind(
        area_code=("Code de la circ. AFE",),
        area_name=("Libellé la circ. AFE",),
    ),
}
# The columns every file has (the office's two only where there are offices).
PERSON = {
    "last_name": "Nom de l'élu",
    "first_name": "Prénom de l'élu",
    "sex": "Code sexe",
    "born": "Date de naissance",
    "profession": "Libellé de la catégorie socio-professionnelle",
    "mandate_since": "Date de début du mandat",
}
OFFICE = "Libellé de la fonction"
OFFICE_SINCE = "Date de début de la fonction"
COLUMNS = [
    "kind",
    "office",
    "commune",
    "area_code",
    "area_name",
    *PERSON,
    "office_since",
]

# Codes that aren't a département's: the collectivities covering more than one, or
# within one. Corsica's assembly is written 94 (the Val-de-Marne's code) in the
# collectivity's column only.
GROUPED = {"6AE": ("67", "68"), "69M": ("69",)}
COLLECTIVITIES = {**GROUPED, "94": ("2A", "2B")}
# The French abroad's deputies' and senators' (ZZ, ZX): no place in France.
ABROAD = {"ZZ", "ZX"}

# Made after loading (faster than kept up to date row by row); dropped before.
MANDATE_INDEXES = [
    "CREATE INDEX extra_elected_mandate_commune ON extra.elected_mandate (commune)",
    "CREATE INDEX extra_elected_mandate_area ON extra.elected_mandate (kind, area_code)",
    """CREATE INDEX extra_elected_mandate_words ON extra.elected_mandate
           USING gin (extra.officer_words(last_name, NULL, first_name))""",
]
INDEX_NAMES = (
    "extra.extra_elected_mandate_commune, extra.extra_elected_mandate_area, "
    "extra.extra_elected_mandate_words"
)


class ElectedOfficials(FrenchSource):
    """France's elected officials (the Ministry of the Interior's register)."""

    id = "fr-elected"
    name = "RNE: France's elected officials (Ministry of the Interior)"
    licence = "Licence Ouverte 2.0 (Etalab)"
    attribution = "Ministère de l'Intérieur (Répertoire national des élus)"
    url = "https://www.data.gouv.fr/datasets/repertoire-national-des-elus-1/"
    FOLDER = EXTRA_DIR / "fr-elected"
    REGISTER = FOLDER / "register"

    CHOICES: ClassVar[dict[str, tuple[str, list[str]]]] = {
        "elected": (
            "Elected officials: mayors, councillors, deputies, senators (the Interior's register)",
            ["elected"],
        ),
    }

    def offer(self, region: dict) -> list[tuple[str, str, str]]:
        if not self.involved(region):
            return []
        saved = self.REGISTER / "cm.csv"
        cost = f"downloaded {downloaded_on(saved)}" if saved.exists() else "77 MB"
        return [
            (
                "elected",
                self.CHOICES["elected"][0],
                f"{cost}; about 120 MB in the database for all of France",
            )
        ]

    def run(self, conn, cur, areas: list[str], only: list[str] | None = None) -> int:
        if only and not any(word in "elected" for word in only):
            return 0
        print(
            f"    elected officials (the Interior's register), {len(areas)} département(s)"
        )
        rows = []
        for kind, path in self.download().items():
            rows += region_mandates(kind, path, areas)
        print(f"      {len(rows)} mandates", flush=True)
        load_mandates(conn, cur, rows, self.id)
        return len(rows)

    def download(self) -> dict[str, Path]:
        """The register's files, by kind (kept; downloaded again with --refresh; one
        stopped short goes on with the files missing)."""
        self.REGISTER.mkdir(parents=True, exist_ok=True)
        kept = {path.stem: path for path in self.REGISTER.glob("*.csv")}
        if set(kept) == set(KINDS) and not self.refresh:
            print(f"      the download of {downloaded_on(kept['cm'])}")
            return kept
        listing = netsafe.safely(
            lambda: netsafe.checked(self.http.get(DATASET)), DATASET
        )
        files = {}
        for kind, url in register_files(listing.json()).items():
            files[kind] = self.REGISTER / f"{kind}.csv"
            if self.refresh:
                files[kind].unlink(missing_ok=True)
            netsafe.fetch_file(url, files[kind])
        return files


def register_files(listing: dict) -> dict[str, str]:
    """The dataset's listing's CSV files whose kind is read here, by kind: their URLs."""
    files = {}
    for resource in listing["resources"]:
        found = KIND_IN_TITLE.search(resource["title"])
        if found and found[1] in KINDS:
            files[found[1]] = resource["url"]
    return files


# --- Reading the files ----------------------------------------------------------


def region_mandates(kind: str, path: Path, areas: list[str]) -> list[tuple]:
    """A file's mandates (COLUMNS' values) of the region's départements, and those
    with no place in France."""
    # The French abroad's files quote their fields; all are UTF-8, some with a BOM.
    with path.open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f, delimiter=";"))
    kept = []
    for row in rows:
        departments = covered(kind, row)
        if departments is None or any(code in areas for code in departments):
            kept.append(mandate(kind, row))
    return kept


def mandate(kind: str, row: dict) -> tuple:
    """A row of a kind's file as the table's (COLUMNS), empty values as none."""
    where = KINDS[kind]
    return (
        kind,
        row.get(OFFICE) or None,
        first_of(row, where.commune),
        first_of(row, where.area_code),
        first_of(row, where.area_name),
        *(row[column] or None for column in PERSON.values()),
        row.get(OFFICE_SINCE) or None,
    )


def first_of(row: dict, columns: tuple[str, ...]) -> str | None:
    """The first of the columns with a value, if any."""
    for column in columns:
        if row.get(column):
            return row[column]
    return None


def covered(kind: str, row: dict) -> tuple[str, ...] | None:
    """The départements a mandate is in ("67", "2A", "974"), from its commune when it
    has one; None when it has no place in France (an MEP, the French abroad's)."""
    commune = first_of(row, KINDS[kind].commune)
    if commune:
        return (commune_department(commune),)
    for column in KINDS[kind].department:
        code = row.get(column)
        if not code:
            continue
        if code in ABROAD:
            return None
        if column == COLLECTIVITY and code in COLLECTIVITIES:
            return COLLECTIVITIES[code]
        return GROUPED.get(code) or (code.zfill(2),)
    return None


def commune_department(commune: str) -> str:
    """A commune's département by its INSEE code: "67300" 67, "97411" 974, "2A004" 2A."""
    return commune[:3] if commune.startswith(("97", "98")) else commune[:2]


# --- Loading --------------------------------------------------------------------


def load_mandates(conn, cur, rows: list[tuple], source_id: str) -> None:
    """The mandates into extra.elected_mandate, replacing what was there (only this
    source fills it), its indexes made again after."""
    buffer = io.StringIO()
    csv.writer(buffer).writerows((source_id, *row) for row in rows)
    buffer.seek(0)
    cur.execute(f"DROP INDEX IF EXISTS {INDEX_NAMES}")
    cur.execute("TRUNCATE extra.elected_mandate")
    cur.copy_expert(
        f"COPY extra.elected_mandate (source, {', '.join(COLUMNS)}) FROM STDIN WITH (FORMAT csv)",
        buffer,
    )
    conn.commit()
    for index in MANDATE_INDEXES:
        cur.execute(index)
    cur.execute("ANALYZE extra.elected_mandate")
    conn.commit()
