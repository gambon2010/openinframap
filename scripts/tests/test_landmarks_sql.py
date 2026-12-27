"""schema/fork/landmarks.sql, run on a real PostgreSQL (a throwaway database, made and
dropped here): which peaks show first, and one mark for a tower OpenStreetMap and the ANFR
both have. Skipped when no database server is reachable (CI)."""

import psycopg2
import pytest
from conftest import SCRIPTS

SCHEMA = SCRIPTS.parent / "schema" / "fork"
TEST_DATABASE = "oimtest_landmarks"
# The project's database server (docker-compose.yml: its superuser), from this computer.
SERVER = {"host": "127.0.0.1", "port": 5432, "user": "postgres", "password": "postgres"}

# What landmarks.sql reads, with only the columns it does.
TABLES = """
    CREATE EXTENSION postgis; CREATE EXTENSION hstore; CREATE SCHEMA extra;
    CREATE TABLE osm_power_line (geometry geometry);
    CREATE TABLE osm_named_way (osm_id text, name text, kind text, type text, ele text, geometry geometry);
    CREATE TABLE osm_peak_height (osm_id text, metres real);
    CREATE TABLE osm_mast (type text, tags hstore, geometry geometry);
    CREATE TABLE osm_water_tower (tags hstore, geometry geometry);
    CREATE TABLE osm_object (tags jsonb, point geometry);
    CREATE TABLE extra.radio_site (support integer, nature text, height real, operators text[], geometry geometry);
"""
# A place some metres east and north of 7° E, 48° N.
PLACE = "ST_Translate(ST_Transform(ST_SetSRID(ST_MakePoint(7, 48), 4326), 3857), %s * 1.4945, %s * 1.4945)"


@pytest.fixture(scope="module")
def cur():
    try:
        admin = psycopg2.connect(**SERVER, dbname="postgres", connect_timeout=3)
    except psycopg2.OperationalError:
        pytest.skip("no database server (bash scripts/start.sh)")
    admin.autocommit = True
    with admin.cursor() as admin_cur:
        admin_cur.execute(f"DROP DATABASE IF EXISTS {TEST_DATABASE}")
        admin_cur.execute(f"CREATE DATABASE {TEST_DATABASE}")
    connection = psycopg2.connect(**SERVER, dbname=TEST_DATABASE)
    try:
        with connection.cursor() as cur:
            cur.execute(TABLES)
            fill(cur)
            for file in ("distances.sql", "landmarks.sql"):
                cur.execute((SCHEMA / file).read_text())
            yield cur
    finally:
        connection.close()
        with admin.cursor() as admin_cur:
            admin_cur.execute(f"DROP DATABASE IF EXISTS {TEST_DATABASE}")
        admin.close()


def fill(cur) -> None:
    peaks = [
        ("n1", "Grand", "1424", 0),
        ("n2", "Shoulder", "1390", 1_000),  # beside a higher one
        ("n3", "Next valley", "1200", 12_000),
        ("n4", "Unmeasured", None, 30_000),  # the terrain's: 900
        ("n5", "Mistake", "14240", 60_000),
    ]
    for osm_id, name, ele, east in peaks:
        cur.execute(
            f"INSERT INTO osm_named_way VALUES (%s, %s, 'peak', 'peak', %s, {PLACE})",
            (osm_id, name, ele, east, 0),
        )
    cur.execute("INSERT INTO osm_peak_height VALUES ('n4', 900)")
    masts = [
        ("Named", {"ref:FR:ANFR": "7; 8"}, 0),
        ("Tall", {"height": "120 m"}, 5_000),
        ("Low", {"height": "30"}, 10_000),
        ("Lights", {"tower:type": "lighting"}, 15_000),
    ]
    for name, tags, north in masts:
        tags = {"name": name, **tags}
        cur.execute(
            f"INSERT INTO osm_mast VALUES ('mast', hstore(%s, %s), {PLACE})",
            (list(tags), list(tags.values()), 0, north),
        )
    supports = [
        (7, "Pylône autostable", 60, 40),  # "Named" gives its number
        (9, "Pylône haubané", 118, 5_050),  # "Tall", 50 m away
        (10, "Pylône autostable", 80, 10_040),  # taller than "Low": another mast
        (11, "Pylône tubulaire", 55, 15_010),  # beside the stadium's lights
        (12, "Immeuble", 90, 20_000),
    ]
    for support, nature, height, north in supports:
        cur.execute(
            f"INSERT INTO extra.radio_site VALUES (%s, %s, %s, ARRAY['TDF'], {PLACE})",
            (support, nature, height, 0, north),
        )


def test_a_peak_shows_from_how_far_it_dominates(cur):
    cur.execute(
        "SELECT name, from_zoom, metres, from_terrain FROM landmark WHERE kind = 'peak'"
    )
    found = {name: rest for name, *rest in cur.fetchall()}
    assert found["Grand"] == [6, 1424, False]
    assert found["Shoulder"][0] == 13
    assert found["Next valley"][0] == 10
    assert found["Unmeasured"] == [10, 900, True]
    # An impossible altitude hides nobody: it's as if it weren't given.
    assert found["Mistake"] == [13, None, False]


def test_a_tower_in_both_sources_is_marked_once(cur):
    cur.execute(
        "SELECT name, metres, operator, from_zoom FROM landmark WHERE kind = 'mast' ORDER BY metres"
    )
    assert cur.fetchall() == [
        (None, 55, "TDF", 10),
        ("Named", 60, "TDF", 10),
        (None, 80, "TDF", 10),
        ("Tall", 120, "TDF", 8),
    ]


def test_a_height_as_mapped(cur):
    cur.execute("""SELECT oim_mapped_metres('120', 360), oim_mapped_metres('62.5 m', 360),
                          oim_mapped_metres('200 ft', 360), oim_mapped_metres('999', 360)""")
    assert cur.fetchone() == (120, 62.5, None, None)
