"""schema/fork/official-ties.sql and official-sites.sql: which place an entry of an official
list is about, which entries are new signs, which stay in doubt. On the project's database
server, in a throwaway database (skipped when it isn't running)."""

import json

import psycopg2
import pytest
from conftest import SCRIPTS

SCHEMA = SCRIPTS.parent / "schema" / "fork"
TEST_DATABASE = "oimtest_official"
# The project's database server (docker-compose.yml: its superuser), from this computer.
SERVER = {"host": "127.0.0.1", "port": 5432, "user": "postgres", "password": "postgres"}
SITE_FILES = [
    "official-checked",
    "site-rules",
    "site-kinds",
    "official-ties",
    "official-sites",
]

TABLES = """
    CREATE EXTENSION IF NOT EXISTS hstore;
    CREATE EXTENSION IF NOT EXISTS unaccent;
    CREATE SCHEMA extra;
    CREATE TABLE extra.official_place (
        source text, number text, kind text, name text, siren bigint, siret bigint, phone text,
        address text, postcode text, town text, opened date, exact boolean, details jsonb,
        geometry geometry(Point, 3857));
    CREATE TABLE extra.company (siret bigint, address text, postcode text, closed date, rough boolean, lon real, lat real);
    -- How far north the data goes, for the distances (distances.sql).
    CREATE TABLE osm_power_line (geometry geometry(Geometry, 3857));
    CREATE TABLE site_made_base (id bigint);
    CREATE TABLE site_feature (id bigint, osm_id bigint, geometry geometry, name text, kind text,
                               category text, importance integer, tags hstore, area float);
"""
PHARMACY = {"amenity": "pharmacy"}
DOCTORS = {"amenity": "doctors"}
# OpenStreetMap's objects, on a line at the equator (a map unit is a metre): their node's
# number, how far east, tags, name, and the kind the map draws them as.
OBJECTS = [
    (1, 0, PHARMACY | {"ref:FR:FINESS": "100"}, "Pharmacie du Port", "pharmacy"),
    (2, 60, PHARMACY | {"ref:FR:FINESS": "100"}, "Pharmacie", "pharmacy"),
    (3, 2000, PHARMACY | {"phone": "+33 3 88 00 00 03"}, "Pharmacie Dupont", "pharmacy"),
    (4, 4000, PHARMACY, "Pharmacie de la Gare", "pharmacy"),
    (5, 6000, PHARMACY, None, "pharmacy"),
    (6, 8000, DOCTORS | {"ref:FR:FINESS": "106"}, "Maison de santé", None),
    (7, 10000, {"amenity": "clinic", "ref:FR:FINESS": "107"}, "Centre Voltaire", "clinic"),
    (8, 12000, {"amenity": "social_facility", "social_facility": "shelter"}, "Refuge Rive", "shelter_homeless"),
    (9, 40000, {"amenity": "hospital"}, "Centre hospitalier Est", "hospital"),
    (10, 42000, {"healthcare": "blood_donation"}, "Maison du don", "blood_donation"),
]  # fmt: skip
# The entries: number, kind, how far east, name, and what else.
ENTRIES = [
    ("100", "pharmacy", 5, "PHARMACIE DU PORT", {}),
    ("101", "pharmacy", 2600, "SELARL MARTIN", {"phone": "0388000003"}),
    ("102", "pharmacy", 4300, "PHARMACIE DE LA GARE", {}),
    ("103", "pharmacy", 6020, "PHARMACIE LEROY", {}),
    ("106", "health_centre", 8010, "MSP DES LILAS", {}),
    ("107", "health_centre", 10010, "CENTRE DE SANTE VOLTAIRE", {}),
    ("108", "shelter", 12010, "CHRS LE REFUGE RIVE", {"details": {"types": ["homeless", "women"]}}),
    # Nothing near.
    ("201", "pharmacy", 20000, "PHARMACIE NEUVE", {}),
    ("202", "pharmacy", 22000, "PHARMACIE VAGUE", {"exact": False}),
    ("203", "hospital", 24000, "HOPITAL SAINT JEAN", {}),
    ("204", "hospital", 26000, "CMP ENFANTS", {}),
    # A body's two shelters on one spot.
    ("205", "shelter", 28000, "CHRS UN", {"siren": 9, "details": {"types": ["homeless"]}}),
    ("206", "shelter", 28010, "PENSION DEUX", {"siren": 9, "details": {"types": ["residence"]}}),
    # Its company has closed; its company is at the same address, whose place is known.
    ("207", "pharmacy", 30000, "PHARMACIE FERMEE", {"siret": 1}),
    ("208", "pharmacy", 32300, "PHARMACIE PLACEE", {"siret": 2, "exact": False}),
    # Settled by hand (below).
    ("209", "hospital", 34000, "HOPITAL SUR", {}),
    ("210", "hospital", 36000, "ESPACE ADOS", {}),
    ("211", "hospital", 38000, "LABORATOIRE DU CH", {}),
    # Another body's unit in a hospital; one of the blood service's, further than others' reach.
    ("212", "hospital", 40020, "SMUR VOISIN", {}),
    ("213", "blood_donation", 42500, "EFS SITE NORD", {}),
]  # fmt: skip
CHECKED = [
    ("list", "209", "new", None, "on its website"),
    ("list", "210", "clinic", None, "a day unit"),
    ("list", "211", "none", None, "a laboratory"),
]
METRES_A_DEGREE = 111_319.49
PLACED_AT = 32000


@pytest.fixture(scope="module")
def database():
    admin = connect("postgres")
    recreate(admin)
    connection = connect(TEST_DATABASE)
    try:
        with connection.cursor() as cur:
            fill(cur)
            run(cur, SITE_FILES)
            yield cur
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


def run(cur, files: list[str]) -> None:
    for name in files:
        cur.execute((SCHEMA / f"{name}.sql").read_text())
        if name == "official-checked":
            cur.executemany(
                "INSERT INTO official_checked VALUES (%s, %s, %s, %s, %s)", CHECKED
            )
        cur.execute("DISCARD TEMP")


def fill(cur) -> None:
    cur.execute(TABLES)
    cur.execute((SCHEMA / "distances.sql").read_text())
    cur.execute((SCHEMA / "osm-objects.sql").read_text())
    for number, east, tags, name, kind in OBJECTS:
        place_object(cur, number, east, tags, name, kind)
    for number, kind, east, name, more in ENTRIES:
        place_entry(cur, number, kind, east, name, more)
    cur.execute(
        """INSERT INTO extra.company VALUES
           (1, NULL, NULL, '2020-01-01', false, 0, 0),
           (2, '5 PL DU MAL FOCH', '67000', NULL, false, %s, 0)""",
        (PLACED_AT / METRES_A_DEGREE,),
    )


POINT = "ST_SetSRID(ST_MakePoint(%s, 0), 3857)"


def place_object(cur, number, east, tags, name, kind) -> None:
    cur.execute(
        f"""INSERT INTO osm_object (osm_id, name, "is", site_key, tags, point, geometry)
            VALUES (%s, %s, '{{site}}', 'amenity', %s, {POINT}, {POINT})""",
        (f"n{number}", name, json.dumps(tags), east, east),
    )
    if kind:
        category = "shelter" if kind.startswith("shelter") else "health"
        cur.execute(
            f"INSERT INTO site_feature VALUES (%s, %s, {POINT}, %s, %s, %s, 2, '', 0)",
            (number, number, east, name, kind, category),
        )


def place_entry(cur, number, kind, east, name, more) -> None:
    cur.execute(
        f"""INSERT INTO extra.official_place
            VALUES ('list', %s, %s, %s, %s, %s, %s, '5 Place du Maréchal Foch', '67000',
                    'TOWN', NULL, %s, %s, {POINT})""",
        (number, kind, name, more.get("siren"), more.get("siret"), more.get("phone"),
         more.get("exact", True), json.dumps(more.get("details", {})), east),
    )  # fmt: skip


def answer(cur, sql: str) -> list:
    cur.execute(sql)
    return cur.fetchall()


def ties(cur) -> dict[str, tuple]:
    return {
        number: (osm_id, clue)
        for number, osm_id, clue in answer(
            cur, "SELECT number, osm_id, clue FROM official_tie"
        )
    }


def states(cur) -> dict[str, tuple]:
    return {
        number: (state, why)
        for number, state, why in answer(
            cur, "SELECT number, state, why FROM official_sign WHERE state <> 'place'"
        )
    }


def test_an_entry_is_tied_by_its_surest_clue(database):
    tied = ties(database)
    assert tied["100"][1] == "number"
    assert tied["101"] == ("n3", "phone")
    assert tied["102"] == ("n4", "name")
    assert tied["103"] == ("n5", "kind")
    assert tied["212"] == ("n9", "inside")


def test_only_what_is_sure_is_new(database):
    state = states(database)
    assert state["201"] == ("new", None)
    assert state["202"] == ("doubt", "position")
    assert state["203"] == ("doubt", "hospital")
    assert state["204"] == ("new", None)
    assert state["207"] == ("doubt", "closed")
    assert state["209"] == ("new", None)
    assert state["213"] == ("doubt", "maybe")


def test_what_was_settled_by_hand_holds(database):
    assert states(database)["211"] == ("none", "none")
    names = drawn(database)
    assert names["HOPITAL SUR"] == "hospital"
    assert names["ESPACE ADOS"] == "clinic"
    assert "LABORATOIRE DU CH" not in names


def test_an_entry_goes_where_its_company_is_when_the_address_agrees(database):
    assert states(database)["208"] == ("new", None)
    [(east,)] = answer(
        database, "SELECT ST_X(geometry) FROM site_feature WHERE name LIKE '%PLACEE'"
    )
    assert east == pytest.approx(PLACED_AT, abs=1)


def drawn(cur) -> dict[str, str]:
    return dict(answer(cur, "SELECT name, kind FROM site_feature"))


def test_what_the_map_draws(database):
    names = drawn(database)
    # A practice that is a health centre is added; a clinic that is one says so.
    assert names["Maison de santé"] == "health_centre"
    assert names["Centre Voltaire"] == "health_centre"
    assert names["Refuge Rive"] == "shelter_homeless_women"
    assert names["CMP ENFANTS"] == "clinic"
    # Two objects with one number: one sign.
    assert (
        len([name for name in names if name in ("Pharmacie du Port", "Pharmacie")]) == 1
    )


def test_a_bodys_shelters_on_one_spot_are_one_sign_of_both_types(database):
    assert drawn(database)["CHRS UN"] == "shelter_homeless_residence"
    assert "PENSION DEUX" not in drawn(database)
    [(signs,)] = answer(
        database,
        "SELECT count(DISTINCT site_id) FROM official_sign WHERE number IN ('205', '206')",
    )
    assert signs == 1


def test_run_again_it_gives_the_same(database):
    before = sorted(
        answer(database, "SELECT name, kind, tags->'own_id' FROM site_feature"), key=str
    )
    run(database, ["official-ties", "official-sites"])
    after = sorted(
        answer(database, "SELECT name, kind, tags->'own_id' FROM site_feature"), key=str
    )
    assert after == before
