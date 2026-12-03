"""scripts/extradata/agence_ore.py's import, run on a real PostGIS: a throwaway database
("oimtest_agence_ore", on the project's database server, made and dropped here), made-up
downloads of each dataset imported twice (the second replacing the first); the lines,
pipes, substations and injection points that come out checked. What's kept out of the
database afterwards (agence_ore_tiles.py) is only recorded. Skipped when no database
server is reachable (CI)."""

import csv
import gzip
import io
import json

import psycopg2
import pytest

from conftest import SCRIPTS
from extradata import agence_ore_tiles
from extradata.agence_ore import FranceAgenceORE

SCHEMA = SCRIPTS.parent / "schema" / "fork"
TEST_DATABASE = "oimtest_agence_ore"
# The project's database server (docker-compose.yml: its superuser), from this computer.
SERVER = {"host": "127.0.0.1", "port": 5432, "user": "postgres", "password": "postgres"}
# The region: a box around Molsheim (degrees: west, south, east, north).
REGION = (7.4, 48.5, 7.6, 48.6)
HEADER = ["code_departement", "nom_grd", "attribute", "date_maj", "geometry"]


def line(*points: tuple[float, float]) -> str:
    return json.dumps({"type": "LineString", "coordinates": points})


def two_lines() -> str:
    """A multi-line of two parts, both in the region."""
    parts = [[(7.45, 48.52), (7.46, 48.52)], [(7.47, 48.53), (7.48, 48.53)]]
    return json.dumps({"type": "MultiLineString", "coordinates": parts})


def point(lon: float, lat: float) -> str:
    return json.dumps({"type": "Point", "coordinates": (lon, lat)})


INSIDE = line((7.45, 48.54), (7.5, 48.55))
OUTSIDE = line((8.5, 48.54), (8.6, 48.55))

# Each dataset's rows: département, operator, its attribute, its date, its shape.
ROWS = {
    "reseau-aerien-basse-tension-bt": [
        ["67", "Enedis", "BT", "2026-01-15", INSIDE],
        ["67", "Enedis", "BT", "", two_lines()],
        ["67", "Enedis", "BT", "2026-01-15", OUTSIDE],
        # No shape: left out.
        ["67", "Enedis", "BT", "2026-01-15", ""],
        # Another département than the region's: left out.
        ["68", "Enedis", "BT", "2026-01-15", INSIDE],
    ],
    "reseau-souterrain-basse-tension-bt": [],
    "reseau-aerien-moyenne-tension-hta": [],
    "reseau-souterrain-moyenne-tension-hta": [
        ["67", "Strasbourg Électricité Réseaux", "HTA", "2025-06-01", INSIDE],
    ],
    "postes-de-distribution-publique-postes-htabt": [
        ["67", "Enedis", "Gare", "2026-01-15", point(7.49, 48.54)],
        ["67", "Enedis", "", "2026-01-15", point(7.5, 48.55)],
        # A line in a points' dataset: left out.
        ["67", "Enedis", "Odd", "2026-01-15", INSIDE],
    ],
    "infrastructures-reseau-gaz": [
        ["67", "GRDF", "Inconnu", "2026-02-01", INSIDE],
        ["67", "Régaz", "MP", "2026-02-01", INSIDE],
    ],
}

BIOMETHANE = [
    {
        "nom_du_projet": "Méthanisation de Molsheim",
        "site_ouvert": "Oui",
        "coordonnees": "48.54,7.49",
        "capacite_de_production_gwh_an": "25",
        "date_de_mes": "2021-03-04T00:00:00",
        "site": "Agricole autonome",
    },
    {"nom_du_projet": "Fermé", "site_ouvert": "Non", "coordonnees": "48.54,7.49"},
    {"nom_du_projet": "Sans place", "site_ouvert": "Oui", "coordonnees": ""},
    {"nom_du_projet": "Loin", "site_ouvert": "Oui", "coordonnees": "45.0,2.0"},
]


def csv_file(header: list[str], rows: list[list[str]]) -> bytes:
    text = io.StringIO()
    writer = csv.writer(text, delimiter=";")
    writer.writerow(header)
    writer.writerows(rows)
    return gzip.compress(text.getvalue().encode())


def write_downloads(folder) -> None:
    """Each dataset's download for all of France, as the source keeps them."""
    for dataset, rows in ROWS.items():
        (folder / dataset).mkdir()
        (folder / dataset / "all.csv.gz").write_bytes(csv_file(HEADER, rows))
    fields = sorted({name for row in BIOMETHANE for name in row})
    rows = [[row.get(name, "") for name in fields] for row in BIOMETHANE]
    biomethane = folder / "points-dinjection-de-biomethane-en-france"
    biomethane.mkdir()
    (biomethane / "all.csv.gz").write_bytes(csv_file(fields, rows))


@pytest.fixture(scope="module")
def database(tmp_path_factory, monkeypatch_module):
    """The throwaway database, extra.sql run and the made-up downloads imported twice;
    the source, what it kept out of the database, and how many it counted each time."""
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
        folder = tmp_path_factory.mktemp("agence-ore")
        write_downloads(folder)
        kept = record_keeping(monkeypatch_module)
        source = FranceAgenceORE()
        monkeypatch_module.setattr(source, "CACHE", folder)
        counts = []
        with connection, connection.cursor() as cur:
            prepare(cur, source)
            for _ in range(2):
                source.duplicates, source.duplicates_by = 0, {}
                counts.append(source.run(connection, cur, ["67"]))
        yield connection, kept, counts
    finally:
        connection.close()
        with admin.cursor() as cur:
            cur.execute(f"DROP DATABASE IF EXISTS {TEST_DATABASE}")
        admin.close()


def record_keeping(patch) -> list[tuple]:
    """agence_ore_tiles' keeping (files on disk) replaced by a record of what was asked."""
    kept: list[tuple] = []
    patch.setattr(
        agence_ore_tiles, "keep_lines", lambda cur, *args: kept.append(("lines", *args))
    )
    patch.setattr(
        agence_ore_tiles, "keep_pipes", lambda cur, *args: kept.append(("pipes", *args))
    )
    patch.setattr(agence_ore_tiles, "make_tiles", lambda: kept.append(("tiles",)))
    patch.setattr(agence_ore_tiles, "kept_count", lambda: 0)
    return kept


@pytest.fixture(scope="module")
def monkeypatch_module():
    with pytest.MonkeyPatch.context() as patch:
        yield patch


def prepare(cur, source: FranceAgenceORE) -> None:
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


def rows(connection, sql: str) -> list[tuple]:
    with connection.cursor() as cur:
        cur.execute(sql)
        return sorted(cur.fetchall(), key=str)


def test_lines_in_the_region_each_part_apart_with_their_class_and_place(database):
    lines = rows(
        database[0],
        "SELECT operator, voltage_class, location, updated::text FROM extra.power_line",
    )
    assert lines == [
        ("Enedis", "BT", "overhead", "2026-01-15"),
        ("Enedis", "BT", "overhead", None),
        ("Enedis", "BT", "overhead", None),
        ("Strasbourg Électricité Réseaux", "HTA", "underground", "2025-06-01"),
    ]


def test_substations_points_only_unnamed_kept_without_a_name(database):
    substations = rows(database[0], "SELECT name, kind FROM extra.power_substation")
    assert substations == [("Gare", "HTA/BT"), (None, "HTA/BT")]


def test_gas_pipes_an_unknown_pressure_stored_as_none(database):
    pipes = rows(
        database[0], "SELECT operator, substance, pressure FROM extra.pipeline"
    )
    assert pipes == [("GRDF", "gas", None), ("Régaz", "gas", "MP")]


def test_biomethane_open_sites_in_the_region_only(database):
    sites = rows(
        database[0],
        "SELECT name, capacity, opened::text, details->>'feedstock' FROM extra.facility",
    )
    assert sites == [
        ("Méthanisation de Molsheim", 25, "2021-03-04", "Agricole autonome")
    ]


def test_imported_again_replaces_and_counts_the_same(database):
    assert database[2][0] == database[2][1] == 4 + 2 + 2 + 1


def test_lines_and_pipes_kept_out_by_dataset_then_the_tiles_made(database):
    kept = database[1]
    first_run = kept[: kept.index(("tiles",)) + 1]
    assert first_run == [
        ("lines", "fr-agence-ore", "reseau-aerien-basse-tension-bt", "overhead", "BT"),
        (
            "lines",
            "fr-agence-ore",
            "reseau-souterrain-basse-tension-bt",
            "underground",
            "BT",
        ),
        (
            "lines",
            "fr-agence-ore",
            "reseau-aerien-moyenne-tension-hta",
            "overhead",
            "HTA",
        ),
        (
            "lines",
            "fr-agence-ore",
            "reseau-souterrain-moyenne-tension-hta",
            "underground",
            "HTA",
        ),
        ("pipes", "fr-agence-ore", "infrastructures-reseau-gaz"),
        ("tiles",),
    ]
