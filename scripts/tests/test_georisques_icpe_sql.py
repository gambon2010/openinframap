"""scripts/extradata/georisques_icpe.py's import, run on a real PostGIS: a throwaway
database ("oimtest_icpe", on the project's database server, made and dropped here),
made-up Géorisques records imported twice (the second replacing the first); the sites
that come out checked. Skipped when no database server is reachable (CI)."""

import psycopg2
import pytest
from conftest import SCRIPTS

from extradata.georisques_icpe import GeorisquesICPE

SCHEMA = SCRIPTS.parent / "schema" / "fork"
TEST_DATABASE = "oimtest_icpe"
# The project's database server (docker-compose.yml: its superuser), from this computer.
SERVER = {"host": "127.0.0.1", "port": 5432, "user": "postgres", "password": "postgres"}
# The region: a box around Molsheim (degrees: west, south, east, north).
REGION = (7.4, 48.5, 7.6, 48.6)


def site(name: str, **more) -> dict:
    """An operating site in Molsheim, under authorisation."""
    return {
        "raisonSociale": name,
        "etatActivite": "En exploitation avec titre",
        "regime": "Autorisation",
        "longitude": 7.49,
        "latitude": 48.54,
        "date_maj": "2026-01-15T10:00:00",
        **more,
    }


RECORDS = [
    site(
        "Dépôt pétrolier",
        statutSeveso="Seveso seuil haut",
        ied=True,
        codeNaf="52.10A",
        commune="MOLSHEIM",
        codeAIOT="0001",
        rubriques=[
            {
                "nature": "Liquides inflammables",
                "quantiteTotale": "1500.0",
                "unite": "t",
            },
            {"nature": "Stockage", "quantiteTotale": "20"},
            {"nature": None},
        ],
        inspections=[
            {"dateInspection": "2024-05-02"},
            {"dateInspection": "2025-09-30"},
        ],
    ),
    site("Parc éolien", eolienne=True, date_maj=None),
    site("Élevage", porcs=True),
    site("Atelier"),
    # Closing: left out.
    site("Ancienne usine", etatActivite="En fin d'exploitation"),
    # No place: left out.
    site("Sans place", longitude=None),
    # Outside the region.
    site("Loin", longitude=2.0, latitude=45.0),
]


@pytest.fixture(scope="module")
def database(monkeypatch_module):
    """The throwaway database, extra.sql run and the made-up records imported twice;
    how many the source counted each time."""
    try:
        admin = psycopg2.connect(**SERVER, dbname="postgres", connect_timeout=3)
    except psycopg2.OperationalError:
        pytest.skip("no database server (bash scripts/start.sh)")
    admin.autocommit = True
    with admin.cursor() as cur:
        cur.execute(f"DROP DATABASE IF EXISTS {TEST_DATABASE}")
        cur.execute(f"CREATE DATABASE {TEST_DATABASE} TEMPLATE template_postgis")
    connection = psycopg2.connect(**SERVER, dbname=TEST_DATABASE)
    try:
        source = GeorisquesICPE()
        monkeypatch_module.setattr(source, "sites", lambda areas: RECORDS)
        counts = []
        with connection, connection.cursor() as cur:
            prepare(cur, source)
            for _ in range(2):
                source.duplicates, source.duplicates_by = 0, {}
                counts.append(source.run(connection, cur, ["67"]))
        yield connection, counts
    finally:
        connection.close()
        with admin.cursor() as cur:
            cur.execute(f"DROP DATABASE IF EXISTS {TEST_DATABASE}")
        admin.close()


@pytest.fixture(scope="module")
def monkeypatch_module():
    with pytest.MonkeyPatch.context() as patch:
        yield patch


def prepare(cur, source: GeorisquesICPE) -> None:
    """The schema, the source's row and the region (as cli.py makes them)."""
    cur.execute("CREATE EXTENSION IF NOT EXISTS unaccent")
    for name in ("distances", "extra"):
        cur.execute((SCHEMA / f"{name}.sql").read_text())
    cur.execute(
        "INSERT INTO extra.source (source, name, licence, attribution) VALUES (%s, %s, %s, %s)",
        (source.id, source.name, source.licence, source.attribution),
    )
    cur.execute(
        """CREATE TEMP TABLE extra_region AS
           SELECT ST_Transform(ST_MakeEnvelope(%s, %s, %s, %s, 4326), 3857) AS geom""",
        REGION,
    )


def details_of(connection, name: str) -> dict:
    with connection.cursor() as cur:
        cur.execute("SELECT details FROM extra.facility WHERE name = %s", (name,))
        return cur.fetchone()[0]


def test_operating_sites_with_a_place_in_the_region_only(database):
    with database[0].cursor() as cur:
        cur.execute(
            "SELECT name, kind, updated::text FROM extra.facility ORDER BY name"
        )
        sites = cur.fetchall()
    assert sites == [
        ("Atelier", "icpe", "2026-01-15"),
        ("Dépôt pétrolier", "icpe", "2026-01-15"),
        ("Parc éolien", "icpe", None),
        ("Élevage", "icpe", "2026-01-15"),
    ]


def test_a_site_s_details_its_activities_and_inspections(database):
    assert details_of(database[0], "Dépôt pétrolier") == {
        "category": "seveso_high",
        "seveso": "Seveso seuil haut",
        "regime": "Autorisation",
        "status": "En exploitation avec titre",
        "ied": True,
        "naf": "52.10A",
        "commune": "MOLSHEIM",
        "activities": ["Liquides inflammables (1500 t)", "Stockage (20)"],
        "inspections": 2,
        "last_inspection": "2025-09-30",
        "aiot": "0001",
    }


def test_a_site_without_details_only_what_it_has(database):
    assert details_of(database[0], "Atelier") == {
        "category": "industry",
        "regime": "Autorisation",
        "status": "En exploitation avec titre",
    }


def test_categories_from_the_kind_of_site(database):
    assert details_of(database[0], "Parc éolien")["category"] == "wind"
    assert details_of(database[0], "Élevage")["category"] == "livestock"


def test_imported_again_replaces_and_counts_the_same(database):
    assert database[1] == [4, 4]
