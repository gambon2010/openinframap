"""schema/fork/depots.sql, run on a real PostgreSQL (a throwaway database, made and dropped
here): where each depot's use comes from, and who else is at its address. Skipped when no
database server is reachable (CI)."""

import psycopg2
import pytest
from conftest import SCRIPTS

SCHEMA = SCRIPTS.parent / "schema" / "fork"
TEST_DATABASE = "oimtest_depots"
# The project's database server (docker-compose.yml: its superuser), from this computer.
SERVER = {"host": "127.0.0.1", "port": 5432, "user": "postgres", "password": "postgres"}

# What depots.sql reads, with only the columns it does.
TABLES = """
    CREATE EXTENSION postgis; CREATE SCHEMA extra;
    CREATE TABLE extra.warehouse (aiot bigint, siret bigint, name text, commune text, insee text,
        street_number text, street_word text, rubriques text[], volume bigint, seveso text, geometry geometry);
    CREATE TABLE extra.food_site (siret bigint, activities text);
    CREATE TABLE extra.activity (code text, label text);
    CREATE TABLE extra.company (siret bigint, name text, activity text, address text, commune text,
        closed date, lon real, lat real, town text, workforce text, opened date,
        rough boolean);
    CREATE TABLE osm_large_building (osm_id text, area integer, geometry geometry);
"""
COLD_STORE = 50000000000001
LANDLORD, DRINKS, FACTORY, COLD = 10000000000001, 20000000000001, 30000000000001, 40000000000001  # fmt: skip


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
            cur.execute((SCHEMA / "distances.sql").read_text())
            cur.execute((SCHEMA / "depot-uses.sql").read_text())
            cur.execute(
                "INSERT INTO depot_finding (depot, use, goods, basis) VALUES (2, 'home', 'books', 'document')"
            )
            cur.execute((SCHEMA / "depots.sql").read_text())
            cur.execute((SCHEMA / "smaller-depots.sql").read_text())
            yield cur
    finally:
        connection.close()
        with admin.cursor() as admin_cur:
            admin_cur.execute(f"DROP DATABASE IF EXISTS {TEST_DATABASE}")
        admin.close()


def fill(cur) -> None:
    warehouses = [
        (1, LANDLORD, 350_000),
        (2, LANDLORD, 100_000),
        (3, DRINKS, 20_000),
        (4, FACTORY, None),
        (5, COLD, 20_000),
    ]
    for aiot, siret, volume in warehouses:
        cur.execute(
            """INSERT INTO extra.warehouse VALUES (%s, %s, 'Owner', 'Town', '67108', '2', 'CHAPPE', '{1510}', %s,
                      'Non Seveso', ST_Transform(ST_SetSRID(ST_MakePoint(7.6, 48.5), 4326), 3857))""",
            (aiot, siret, volume),
        )
    companies = [
        (LANDLORD, "Owner", "68.20B", "2 RUE CLAUDE CHAPPE", None),
        (DRINKS, "Drinks", "46.34Z", "9 RUE X", None),
        (FACTORY, "Factory", "10.13A", "9 RUE X", None),
        (COLD, "Cold", "52.10A", "9 RUE X", "2024-01-01"),
        (5, "Tenant", "46.90Z", "2 RUE CLAUDE CHAPPE", None),
        (6, "Gone", "46.90Z", "2 RUE CLAUDE CHAPPE", "2020-01-01"),
        (7, "Baker", "47.24Z", "2 RUE CLAUDE CHAPPE", None),
        (8, "Next door", "46.90Z", "22 RUE CLAUDE CHAPPE", None),
    ]
    for siret, name, activity, address, closed in companies:
        cur.execute(
            "INSERT INTO extra.company VALUES (%s, %s, %s, %s, '67108', %s, 7.6, 48.5, 'Town')",
            (siret, name, activity, address, closed),
        )
    fill_buildings(cur)
    cur.execute(
        "INSERT INTO extra.food_site VALUES (%s, 'I(CP);0(CS)'), (%s, 'VI(PP)')",
        (COLD, FACTORY),
    )


def fill_buildings(cur) -> None:
    """Three large buildings in a row away from the register's: two companies in the first,
    ten in the second; an approved cold store beside the third."""
    for number in (1, 2, 3):
        cur.execute(
            """INSERT INTO osm_large_building VALUES (%s, 3000, ST_Transform(ST_MakeEnvelope(
                   7.7, 48.5 + %s * 0.01, 7.701, 48.501 + %s * 0.01, 4326), 3857))""",
            (f"w{number}", number, number),
        )
    companies = [
        (51, "Pro", "46.90Z", "", 48.5105),
        (52, "Big", "46.38B", "21", 48.5105),
        (53, "Carrier", "52.10B", "31", 48.5105),
    ]
    companies += [(60 + n, f"Office {n}", "46.90Z", "", 48.5205) for n in range(10)]
    companies += [(COLD_STORE, "Ice", "46.32A", "", 48.5325)]
    for siret, name, activity, workforce, lat in companies:
        cur.execute(
            """INSERT INTO extra.company (siret, name, activity, workforce, lon, lat, town)
               VALUES (%s, %s, %s, %s, 7.7005, %s, 'Town')""",
            (siret, name, activity, workforce, lat),
        )
    cur.execute("INSERT INTO extra.food_site VALUES (%s, '0(CS)')", (COLD_STORE,))


def depot(cur, aiot: int, columns: str) -> tuple:
    cur.execute(f"SELECT {columns} FROM depot WHERE id = %s", (aiot,))
    return cur.fetchone()


def test_a_landlord_s_warehouse_is_unknown(cur):
    assert depot(cur, 1, "use, basis") == ("unknown", None)


def test_what_was_found_by_hand_comes_first(cur):
    assert depot(cur, 2, "use, basis, goods") == ("home", "document", "books")


def test_the_company_s_activity_tells(cur):
    assert depot(cur, 3, "use, basis") == ("drinks", "activity")


def test_a_factory_approved_for_food_is_a_factory(cur):
    assert depot(cur, 4, "use, basis") == ("factory", "activity")


def test_an_approved_cold_store_and_a_company_that_left(cur):
    assert depot(cur, 5, "use, basis, company_closed::text") == ("food_cold", "food_list", "2024-01-01")  # fmt: skip


def test_who_else_is_at_the_very_address(cur):
    # Not the closed one, the shop, nor the next number.
    assert depot(cur, 1, "also_here") == ("Tenant",)
    assert depot(cur, 1, "seveso") == (None,)


def test_the_largest_show_first(cur):
    assert [depot(cur, aiot, "from_zoom")[0] for aiot in (1, 2, 3, 4)] == [6, 8, 10, 10]


def test_a_large_building_s_depot_is_its_largest_wholesaler(cur):
    found = depot(cur, 52, "name, use, building_area, from_zoom, also_here")
    assert found == ("Big", "food", 3000, 11, "Carrier, Pro")
    assert depot(cur, 51, "name") is None


def test_offices_are_no_depot_but_a_cold_store_is(cur):
    assert depot(cur, 60, "name") is None
    assert depot(cur, COLD_STORE, "use, basis") == ("food_cold", "food_list")


def test_every_activity_s_use_has_its_icon(cur):
    icons = SCRIPTS.parent / "web" / "src" / "icons"
    cur.execute("SELECT DISTINCT use FROM depot_activity")
    missing = [use for (use,) in cur.fetchall() if not (icons / f"depot_{use}.svg").exists()]  # fmt: skip
    assert missing == []
