"""schema/fork/military-units.sql's unit key, run on a real PostgreSQL (a throwaway
database, made and dropped here): a unit's abbreviation and the ways a person types it
give one key. Skipped when no database server is reachable (CI)."""

import re

import psycopg2
import pytest
from conftest import SCRIPTS

UNITS_SQL = SCRIPTS.parent / "schema" / "fork" / "military-units.sql"
TEST_DATABASE = "oimtest_units"
# The project's database server (docker-compose.yml: its superuser), from this computer.
SERVER = {"host": "127.0.0.1", "port": 5432, "user": "postgres", "password": "postgres"}
UNIT_KEY = re.compile(r"CREATE OR REPLACE FUNCTION oim_unit_key.*?\$\$;", re.DOTALL)


@pytest.fixture(scope="module")
def database():
    try:
        admin = psycopg2.connect(**SERVER, dbname="postgres", connect_timeout=3)
    except psycopg2.OperationalError:
        pytest.skip("no database server (bash scripts/start.sh)")
    admin.autocommit = True
    with admin.cursor() as cur:
        cur.execute(f"DROP DATABASE IF EXISTS {TEST_DATABASE}")
        cur.execute(f"CREATE DATABASE {TEST_DATABASE}")
    connection = psycopg2.connect(**SERVER, dbname=TEST_DATABASE)
    try:
        with connection, connection.cursor() as cur:
            cur.execute("CREATE EXTENSION IF NOT EXISTS unaccent")
            found = UNIT_KEY.search(UNITS_SQL.read_text())
            assert found, "oim_unit_key not in military-units.sql"
            cur.execute(found[0])
        yield connection
    finally:
        connection.close()
        with admin.cursor() as cur:
            cur.execute(f"DROP DATABASE IF EXISTS {TEST_DATABASE}")
        admin.close()


def key(database, text: str) -> str:
    with database.cursor() as cur:
        cur.execute("SELECT oim_unit_key(%s)", (text,))
        return cur.fetchone()[0]


def test_an_abbreviation_however_typed(database):
    for typed in ("2e REP", "2ème rep", "2 REP", "2e R.E.P.", "2eme REP"):
        assert key(database, typed) == "2rep"
    for typed in ("1er RPIMa", "1 rpima", "1er R.P.I.Ma"):
        assert key(database, typed) == "1rpima"
    assert key(database, "152e RI") == key(database, "152 ri") == "152ri"


def test_letters_starting_like_an_ending_are_kept(database):
    # "13e RDP", not "13 DP": only a whole ending goes.
    assert key(database, "13e RDP") == "13rdp"
    assert key(database, "1re DIV") == "1div"
