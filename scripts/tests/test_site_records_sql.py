"""schema/fork/site-records.sql: which place an entry of the register is about. On the
project's database server, in a throwaway database (skipped when it isn't running)."""

import json

import psycopg2
import pytest
from conftest import SCRIPTS

SCHEMA = SCRIPTS.parent / "schema" / "fork"
TEST_DATABASE = "oimtest_site_records"
# The project's database server (docker-compose.yml: its superuser), from this computer.
SERVER = {"host": "127.0.0.1", "port": 5432, "user": "postgres", "password": "postgres"}

TABLES = """
    CREATE SCHEMA extra;
    CREATE TABLE extra.facility (source text, kind text, details jsonb, geometry geometry(Point, 3857));
    -- How far north the data goes, for the distances (distances.sql).
    CREATE TABLE osm_power_line (geometry geometry(Geometry, 3857));
    CREATE TABLE depot (id bigint, from_zoom integer);
    CREATE TABLE site_feature (osm_id bigint, kind text, category text, geometry geometry);
    CREATE TABLE site_plant (layer text, osm_id bigint, geometry geometry);
"""
# A place is a square 100 m wide (at the equator, where a unit is a metre).
SITES = [
    (1, "landfill", "water_waste", 0),
    (2, "hospital", "health", 1000),
    (3, "silo", "food", 2000),
    (4, "silo", "food", 2150),
]
PLANTS = [("power_plant", 5, 3000)]
WASTE = ["Installation de stockage de déchets non dangereux"]
# An entry's number, where it stands (metres east), its trade and its activities.
ENTRIES = [
    ("0000000009", 50, "52", ["Entrepôt couvert"]),
    ("0000000010", 50, "38", WASTE),
    ("0000000011", 130, "38", WASTE),
    ("0000000012", 1130, "86", []),
    ("0000000013", 1050, "43", ["Combustion"]),
    ("0000000014", 2125, "46", ["Silos plats"]),
    ("0000000015", 2050, "46", ["Silos plats"]),
    ("0000000016", 3050, None, ["Combustion"]),
    ("0000000017", 3050, "35", ["Eoliennes de + de 50 m"]),
]


@pytest.fixture(scope="module")
def tied():
    """The entries tied to a place: number -> (home, kind, id, clue)."""
    admin = connect("postgres")
    recreate(admin)
    connection = connect(TEST_DATABASE)
    try:
        with connection.cursor() as cur:
            fill(cur)
            cur.execute(
                "SELECT record, home, place_kind, place_id, clue FROM site_record"
            )
            yield {record: place for record, *place in cur.fetchall()}
    finally:
        connection.close()
        with admin.cursor() as cur:
            cur.execute(f"DROP DATABASE IF EXISTS {TEST_DATABASE}")
        admin.close()


def connect(name: str):
    try:
        connection = psycopg2.connect(**SERVER, dbname=name, connect_timeout=3)
    except psycopg2.OperationalError:
        pytest.skip("no database server")
    connection.autocommit = True
    return connection


def recreate(admin) -> None:
    with admin.cursor() as cur:
        cur.execute(f"DROP DATABASE IF EXISTS {TEST_DATABASE}")
        cur.execute(f"CREATE DATABASE {TEST_DATABASE} TEMPLATE template_postgis")


def fill(cur) -> None:
    square = "ST_MakeEnvelope(%s, 0, %s, 100, 3857)"
    cur.execute(TABLES)
    cur.execute((SCHEMA / "distances.sql").read_text())
    for osm_id, kind, category, east in SITES:
        cur.execute(
            f"INSERT INTO site_feature VALUES (%s, %s, %s, {square})",
            (osm_id, kind, category, east, east + 100),
        )
    for layer, osm_id, east in PLANTS:
        cur.execute(
            f"INSERT INTO site_plant VALUES (%s, %s, {square})",
            (layer, osm_id, east, east + 100),
        )
    cur.execute("INSERT INTO depot VALUES (9, 8)")
    for aiot, east, trade, activities in ENTRIES:
        details = {"aiot": aiot, "naf": trade, "activities": activities}
        cur.execute(
            """INSERT INTO extra.facility
               VALUES ('register', 'icpe', %s, ST_SetSRID(ST_MakePoint(%s, 50), 3857))""",
            (json.dumps(details), east),
        )
    cur.execute((SCHEMA / "site-records.sql").read_text())


def test_a_depot_is_the_registers_own_entry(tied):
    assert tied["0000000009"] == ["depots", "depot", 9, "number"]


def test_a_landfill_is_its_own_entry_not_its_neighbours(tied):
    assert tied["0000000010"] == ["sites_water_waste", "landfill", 1, "inside"]
    assert "0000000011" not in tied


def test_a_hospital_beside_its_entry_but_not_a_workshop_in_it(tied):
    assert tied["0000000012"] == ["sites_health", "hospital", 2, "near"]
    assert "0000000013" not in tied


def test_between_two_silos_which_one_isnt_known(tied):
    assert "0000000014" not in tied
    assert tied["0000000015"][2:] == [3, "inside"]


def test_a_plant_when_the_trade_says_so(tied):
    assert "0000000016" not in tied
    assert tied["0000000017"] == ["power_", "power_plant", 5, "inside"]
