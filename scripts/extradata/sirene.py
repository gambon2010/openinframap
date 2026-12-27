"""Fork: extra data (scripts/extra_data.py): France's companies' establishments, open and
closed, from INSEE's SIRENE (data.gouv.fr, monthly, three Parquet files: the
establishments, their companies, their positions), for the search box (web-backend
search/companies.py: "boulangerie paul molsheim", a SIRET or a SIREN) and the companies'
filters (web-backend directory/). DuckDB joins the files and keeps the region's
départements into a CSV file, loaded by one COPY; the activities' (NAF rév. 2) and legal
forms' labels from small files of their own."""

from __future__ import annotations

import json
from pathlib import Path
from typing import ClassVar

import duckdb
import psycopg2.extras

import netsafe
from offline_maps.departements import DEPARTEMENTS

from .base import EXTRA_DIR, downloaded_on
from .france import FrenchSource
from .people import place_people

COMPANIES_DATASET = "https://www.data.gouv.fr/api/1/datasets/base-sirene-des-entreprises-et-de-leurs-etablissements-siren-siret/"
POSITIONS_DATASET = "https://www.data.gouv.fr/api/1/datasets/geolocalisation-des-etablissements-du-repertoire-sirene-pour-les-etudes-statistiques/"
# NAF rév. 2's 732 activities with their labels (a Parquet file on data.gouv.fr).
ACTIVITIES = "https://static.data.gouv.fr/resources/naf-1/20231123-121750/nafr2.parquet"
# INSEE's legal forms' labels, from the Annuaire des entreprises (the State's company
# directory, its search-api repository): INSEE itself has them in an old Excel file only.
LEGAL_FORMS = "https://raw.githubusercontent.com/annuaire-entreprises-data-gouv-fr/search-api/main/app/labels/natures-juridiques.json"
# How sure a position is (qualite_xy): this one is a street INSEE couldn't find, placed at
# random in its commune (half of them over 7.7 km from the right place).
ROUGH_POSITION = "33"

# The files kept, and the title each starts with in its dataset (its Parquet copy).
FILES = {
    "companies.parquet": (COMPANIES_DATASET, "Sirene : Fichier StockUniteLegale -"),
    "establishments.parquet": (
        COMPANIES_DATASET,
        "Sirene : Fichier StockEtablissement -",
    ),
    "positions.parquet": (POSITIONS_DATASET, "Sirene : Fichier géolocalisation"),
}
# DuckDB's memory while joining (the rest spills to disk, in the files' folder).
DUCKDB_MEMORY = "8GB"

# The establishments with a position in the région's départements (by their commune's
# code: "67482", "2A004", "97411"), named by their sign, else their company's name (a
# person's: first and last name); those whose names aren't published left out.
ESTABLISHMENTS = """
    COPY (
        SELECT siret, source, name, CASE WHEN legal_name <> name THEN legal_name END,
               activity, address, postcode, town, opened, closed, head_office, workforce, lon, lat,
               commune, legal_form, category, rough
          FROM (
            SELECT e.siret::BIGINT AS siret, {source} AS source,
                   coalesce(nullif(e.enseigne1Etablissement, ''),
                            nullif(e.denominationUsuelleEtablissement, ''), c.name) AS name,
                   c.name AS legal_name,
                   CASE WHEN e.nomenclatureActivitePrincipaleEtablissement = 'NAFRev2'
                        THEN e.activitePrincipaleEtablissement END AS activity,
                   nullif(concat_ws(' ', e.numeroVoieEtablissement, e.indiceRepetitionEtablissement,
                                    e.typeVoieEtablissement, e.libelleVoieEtablissement), '') AS address,
                   e.codePostalEtablissement AS postcode, e.libelleCommuneEtablissement AS town,
                   e.dateCreationEtablissement AS opened,
                   CASE WHEN e.etatAdministratifEtablissement = 'F' THEN e.dateDebut END AS closed,
                   coalesce(e.etablissementSiege, false) AS head_office,
                   nullif(nullif(e.trancheEffectifsEtablissement, 'NN'), '') AS workforce,
                   p.x_longitude AS lon, p.y_latitude AS lat,
                   e.codeCommuneEtablissement AS commune, c.legal_form, c.category,
                   p.qualite_xy = {rough} AS rough
              FROM read_parquet({establishments}) e
              JOIN read_parquet({positions}) p ON p.siret = e.siret
              LEFT JOIN (
                  SELECT siren, categorieJuridiqueUniteLegale AS legal_form,
                         categorieEntreprise AS category,
                         coalesce(nullif(denominationUniteLegale, ''), nullif(denominationUsuelle1UniteLegale, ''),
                                  nullif(trim(concat_ws(' ', coalesce(prenomUsuelUniteLegale, prenom1UniteLegale),
                                                        coalesce(nomUsageUniteLegale, nomUniteLegale))), '')) AS name
                    FROM read_parquet({companies})) c ON c.siren = e.siren
             WHERE p.x_longitude IS NOT NULL AND p.y_latitude IS NOT NULL
               AND (substr(e.codeCommuneEtablissement, 1, 2) IN ({areas})
                    OR substr(e.codeCommuneEtablissement, 1, 3) IN ({areas}))
          ) found
         WHERE name IS NOT NULL AND name <> '[ND]'
    ) TO {csv} (FORMAT csv, HEADER false)
"""
COLUMNS = (
    "siret, source, name, legal_name, activity, address, postcode, town, opened, closed, "
    "head_office, workforce, lon, lat, commune, legal_form, category, rough"
)
# Made after loading (faster than kept up to date row by row); dropped before.
COMPANY_INDEXES = [
    """CREATE INDEX extra_company_words ON extra.company
           USING gin (extra.company_words(name, legal_name, town, postcode))""",
    """CREATE INDEX extra_company_name_words ON extra.company
           USING gin (extra.company_name_words(name, legal_name))""",
    "CREATE INDEX extra_company_position ON extra.company USING gist (point(lon, lat))",
]
INDEX_NAMES = "extra.extra_company_words, extra.extra_company_name_words, extra.extra_company_position"


class SireneCompanies(FrenchSource):
    """France's companies' establishments, open and closed (INSEE's SIRENE)."""

    id = "fr-sirene"
    name = "SIRENE: France's companies and their establishments (INSEE)"
    licence = "Licence Ouverte 2.0 (Etalab)"
    attribution = "INSEE (SIRENE)"
    url = "https://www.data.gouv.fr/datasets/base-sirene-des-entreprises-et-de-leurs-etablissements-siren-siret/"
    FOLDER = EXTRA_DIR / "fr-sirene"

    CHOICES: ClassVar[dict[str, tuple[str, list[str]]]] = {
        "companies": (
            "Companies and their establishments, open and closed, for the search box (SIRENE)",
            ["companies"],
        ),
    }

    def offer(self, region: dict) -> list[tuple[str, str, str]]:
        if not self.involved(region):
            return []
        saved = self.FOLDER / "establishments.parquet"
        cost = (
            f"downloaded {downloaded_on(saved)}"
            if saved.exists()
            else "3.8 GB, once for all of France"
        )
        return [
            (
                "companies",
                self.CHOICES["companies"][0],
                f"{cost}; about 10 GB in the database for all of France",
            )
        ]

    def run(self, conn, cur, areas: list[str], only: list[str] | None = None) -> int:
        if only and not any(word in "companies" for word in only):
            return 0
        print(f"    companies (SIRENE), {len(areas)} département(s)")
        self.download()
        import_activities(conn, cur, self.FOLDER / "activities.parquet")
        import_legal_forms(conn, cur)
        import_departements(conn, cur)
        csv = self.FOLDER / "establishments.csv"
        try:
            kept = write_establishments(self.FOLDER, csv, self.id, areas)
            print(f"      {kept} establishments with a position", flush=True)
            load_establishments(conn, cur, csv)
            place_people(conn, cur)
        finally:
            csv.unlink(missing_ok=True)  # 6 GB for France: made again from the files
        return kept

    def download(self) -> None:
        """The three files and the activities' labels (kept; downloaded again with
        --refresh)."""
        self.FOLDER.mkdir(parents=True, exist_ok=True)
        wanted = {**{name: None for name in FILES}, "activities.parquet": ACTIVITIES}
        if self.refresh:
            for name in wanted:
                (self.FOLDER / name).unlink(missing_ok=True)
        missing = [name for name in wanted if not (self.FOLDER / name).exists()]
        if not missing:
            print(
                f"      the download of {downloaded_on(self.FOLDER / 'establishments.parquet')}"
            )
            return
        for name in missing:
            url = wanted[name] or self.latest_url(*FILES[name])
            netsafe.fetch_file(url, self.FOLDER / name)

    def latest_url(self, dataset: str, title: str) -> str:
        """A dataset's latest Parquet file whose title starts so (newest first)."""
        response = netsafe.safely(
            lambda: netsafe.checked(self.http.get(dataset)), dataset
        )
        for resource in response.json()["resources"]:
            if resource.get("format") == "parquet" and resource["title"].startswith(
                title
            ):
                return resource["url"]
        raise SystemExit(
            f"SIRENE: no Parquet file titled “{title}…” in {dataset} (the dataset changed: "
            "update FILES in scripts/extradata/sirene.py)."
        )


def import_activities(conn, cur, path: Path) -> None:
    """The activities' codes and labels with their divisions' and sections', replacing
    those there."""
    rows = duckdb.execute(
        f"""SELECT NIV5, LIB_NIV5, NIV2, LIB_NIV2, NIV1, LIB_NIV1
              FROM read_parquet({literal(str(path))})"""
    ).fetchall()
    cur.execute("TRUNCATE extra.activity")
    psycopg2.extras.execute_values(
        cur,
        """INSERT INTO extra.activity
                  (code, label, division, division_label, section, section_label) VALUES %s""",
        rows,
    )
    conn.commit()


def import_legal_forms(conn, cur) -> None:
    """The legal forms' codes and labels, replacing those there."""
    data = netsafe.fetch(LEGAL_FORMS)
    if data is None:
        raise SystemExit(
            f"SIRENE: the legal forms' labels are gone from {LEGAL_FORMS}."
        )
    rows = [(code, label.strip()) for code, label in json.loads(data).items()]
    cur.execute("TRUNCATE extra.legal_form")
    psycopg2.extras.execute_values(cur, "INSERT INTO extra.legal_form VALUES %s", rows)
    conn.commit()


def import_departements(conn, cur) -> None:
    """The départements' names, replacing those there."""
    rows = [(code, name) for code, (name, *_) in DEPARTEMENTS.items()]
    cur.execute("TRUNCATE extra.departement")
    psycopg2.extras.execute_values(cur, "INSERT INTO extra.departement VALUES %s", rows)
    conn.commit()


def write_establishments(
    folder: Path, csv: Path, source_id: str, areas: list[str]
) -> int:
    """The region's establishments into a CSV file (the companies table's columns);
    how many."""
    with duckdb.connect() as db:
        db.execute(f"SET memory_limit = '{DUCKDB_MEMORY}'")
        db.execute("SET enable_progress_bar = false")
        db.execute(f"SET temp_directory = '{folder / 'duckdb-temp'}'")
        written = db.execute(
            ESTABLISHMENTS.format(
                csv=literal(str(csv)),
                source=literal(source_id),
                areas=", ".join(literal(area) for area in areas),
                establishments=literal(str(folder / "establishments.parquet")),
                positions=literal(str(folder / "positions.parquet")),
                companies=literal(str(folder / "companies.parquet")),
                rough=literal(ROUGH_POSITION),
            )
        ).fetchone()
    return int(written[0]) if written else 0


def literal(text: str) -> str:
    """A value written into DuckDB's SQL (its COPY takes no parameters), quoted."""
    return "'" + text.replace("'", "''") + "'"


def load_establishments(conn, cur, csv: Path) -> None:
    """The CSV file into extra.company, replacing what was there (only this source
    fills it), its indexes made again after."""
    cur.execute(f"DROP INDEX IF EXISTS {INDEX_NAMES}")
    cur.execute("TRUNCATE extra.company")
    with csv.open("rb") as f:
        cur.copy_expert(
            f"COPY extra.company ({COLUMNS}) FROM STDIN WITH (FORMAT csv)", f
        )
    conn.commit()
    print("      loaded; indexing", flush=True)
    for index in COMPANY_INDEXES:
        cur.execute(index)
    cur.execute("ANALYZE extra.company")
    conn.commit()
