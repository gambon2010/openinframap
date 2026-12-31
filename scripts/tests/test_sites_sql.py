"""schema/fork/sites.sql and the files it reads, run on a real PostGIS: a throwaway
database ("oimtest_sites", on the project's database server, made and dropped here)
holding a few made-up sites; the kinds that come out checked. Skipped when no
database server is reachable (CI): the string tests elsewhere can't see how Postgres
reads the SQL (an unnamed site's override once matched nothing: NULL = '' is never
true)."""

import json

import psycopg2
import pytest
from conftest import SCRIPTS

import osm_objects

SCHEMA = SCRIPTS.parent / "schema" / "fork"
TEST_DATABASE = "oimtest_sites"
# The project's database server (docker-compose.yml: its superuser), from this computer.
SERVER = {"host": "127.0.0.1", "port": 5432, "user": "postgres", "password": "postgres"}
# What sites.sql reads besides osm_object: upstream's tables (imposm's), empty here.
UPSTREAM_TABLES = """
    CREATE TABLE osm_petroleum_site (osm_id bigint, geometry geometry(Geometry, 3857));
    CREATE TABLE power_plant (osm_id bigint, geometry geometry(Geometry, 3857));
    CREATE TABLE osm_wastewater_plant (osm_id bigint, geometry geometry(Geometry, 3857));
    CREATE TABLE osm_water_treatment_plant (osm_id bigint, geometry geometry(Geometry, 3857));
    CREATE TABLE osm_mast (type text, tags hstore, geometry geometry(Geometry, 3857));
    CREATE TABLE osm_telecom_antenna (tags hstore, geometry geometry(Geometry, 3857));
    CREATE TABLE osm_power_line (geometry geometry(Geometry, 3857));
"""
SITE_FILES = [
    "site-rules",
    "site-overrides-named",
    "site-overrides-unnamed",
    "site-overrides-closed",
    "site-overrides-not-military",
    "site-overrides-likely",
    "site-overrides",
    "site-kinds",
    "site-plants",
    "sites",
    "site-parts",
]
# An unnamed site site-overrides-unnamed.sql sets the kind of: the Citadelle de Bayonne.
OVERRIDDEN_UNNAMED = 1066080931
# A named one site-overrides-closed.sql sets as disused.
OVERRIDDEN_CLOSED = 632602913
# One site-overrides-likely.sql says is perhaps a depot: Landivisiau's air base.
LIKELY_DEPOT = 987153816
# Where the made-up sites are (degrees), and a metre in degrees there (roughly).
LON, LAT = 7.75, 48.58
METRE = 1 / 111_000


def square(east_m: float, north_m: float, side_m: float) -> dict:
    """A square `side_m` metres wide, its corner east_m and north_m from (LON, LAT)."""
    x0, y0 = LON + east_m * METRE * 1.5, LAT + north_m * METRE
    x1, y1 = x0 + side_m * METRE * 1.5, y0 + side_m * METRE
    return {
        "type": "Polygon",
        "coordinates": [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]],
    }


# The made-up sites: OSM id, tags, shape.
SITES = [
    (f"w{OVERRIDDEN_UNNAMED}", {"landuse": "military"}, square(0, 0, 100)),
    # A named barracks, an unnamed plot across the road from it, one far from it.
    (
        "w101",
        {"military": "barracks", "name": "Quartier Kléber Test"},
        square(5000, 0, 200),
    ),
    ("w102", {"landuse": "military"}, square(5230, 0, 80)),
    ("w103", {"landuse": "military"}, square(5800, 0, 80)),
    # An unnamed area of 100 ha with nothing around it.
    ("w104", {"landuse": "military"}, square(20000, 0, 1000)),
    # The Maginot line's works: disused; a barracks named after the minister: in use.
    (
        "w105",
        {"military": "barracks", "name": "Ligne Maginot Casernement du Test"},
        square(0, 5000, 100),
    ),
    (
        "w106",
        {"military": "barracks", "name": "Quartier Maginot"},
        square(0, 8000, 100),
    ),
    # An air base, and an unnamed plot along its fence.
    (
        "w107",
        {"military": "airfield", "name": "Base aérienne Test"},
        square(0, 20000, 1500),
    ),
    ("w108", {"landuse": "military"}, square(1520, 20000, 60)),
    # A danger area in it, perhaps its ammunition dump.
    (
        f"w{LIKELY_DEPOT}",
        {"landuse": "military", "military": "danger_area"},
        square(500, 20500, 200),
    ),
    # Two works of one place, with no military area around them.
    (
        "w109",
        {"military": "bunker", "name": "Ligne Maginot Kasematte Testberg 1"},
        square(30000, 0, 15),
    ),
    (
        "w110",
        {"military": "bunker", "name": "Ligne Maginot Casemate du Testberg"},
        square(30300, 0, 15),
    ),
    # Unnamed plots sharing a Wikipedia article (Issoudun's transmitter's kind).
    (
        "w111",
        {"landuse": "military", "wikipedia": "fr:Émetteur de Test"},
        square(0, 40000, 100),
    ),
    (
        "w112",
        {"landuse": "military", "wikipedia": "fr:Émetteur de Test"},
        square(300, 40000, 100),
    ),
    (
        "w113",
        {"landuse": "military", "wikipedia": "fr:Émetteur de Test"},
        square(600, 40000, 100),
    ),
    # A fort known by its name alone with only disused works in it: a ruin, and its
    # works with it; one with something in use in it stays in use.
    (
        "w114",
        {"landuse": "military", "name": "Ouvrage du Test"},
        square(10000, 10000, 300),
    ),
    ("w115", {"military": "bunker", "name": "Bloc 1"}, square(10100, 10100, 20)),
    (
        "w116",
        {"landuse": "military", "name": "Fort de Testville"},
        square(15000, 10000, 300),
    ),
    ("w117", {"military": "bunker", "name": "Bloc 2"}, square(15100, 10100, 20)),
    (
        "w118",
        {"military": "barracks", "name": "Quartier du Fort"},
        square(15200, 10200, 40),
    ),
    # A ruin tagged as a base.
    (
        "w119",
        {
            "military": "base",
            "ruins": "yes",
            "historic": "fort",
            "name": "Batterie Test",
        },
        square(20000, 20000, 100),
    ),
    # A training ground with a plain bunker, a Maginot block, a ruined shelter, a guard
    # post and an unnamed area with a guard post of its own.
    (
        "w120",
        {"military": "training_area", "name": "Camp du Test"},
        square(30000, 30000, 2000),
    ),
    ("w121", {"military": "bunker"}, square(30100, 30100, 20)),
    (
        "w122",
        {"military": "bunker", "description": "Casemate de la ligne Maginot"},
        square(30200, 30100, 20),
    ),
    ("w123", {"military": "ammunition", "ruins": "military"}, square(30300, 30100, 20)),
    ("w124", {"military": "checkpoint"}, square(30400, 30100, 10)),
    ("w125", {"landuse": "military"}, square(40000, 30000, 300)),
    ("w126", {"military": "checkpoint"}, square(40100, 30100, 10)),
    # A closed site set by hand, a base in use inside it.
    (
        f"w{OVERRIDDEN_CLOSED}",
        {"landuse": "military", "name": "Caserne Corbineau"},
        square(45000, 30000, 300),
    ),
    ("w127", {"military": "base"}, square(45100, 30100, 50)),
    # The Garde républicaine by its operator, the riot police by a numbered name.
    (
        "w128",
        {"military": "barracks", "operator": "Garde Républicaine"},
        square(50000, 30000, 50),
    ),
    (
        "w129",
        {"military": "barracks", "name": "Caserne CRS16"},
        square(51000, 30000, 50),
    ),
    # Tanks: of fuel, not said, of slurry; one of oil and a silo in the power plant below.
    ("w130", {"man_made": "storage_tank", "content": "LPG"}, square(60000, 0, 20)),
    ("w131", {"man_made": "storage_tank"}, square(60100, 0, 20)),
    ("w132", {"man_made": "storage_tank", "content": "slurry"}, square(60200, 0, 20)),
    ("w133", {"man_made": "storage_tank", "content": "oil"}, square(61000, 0, 20)),
    ("w134", {"man_made": "silo"}, square(61100, 0, 20)),
    ("w135", {"waterway": "dam", "name": "Barrage du Test"}, square(62000, 0, 20)),
    # A dam that is a power plant.
    ("w136", {"waterway": "dam", "name": "Barrage-usine"}, square(63000, 0, 20)),
]
POWER_PLANT, PLANT_SHAPE = 900, square(60900, -100, 500)
# A TDF transmitter's mast in the first plot.
MAST = (
    "INSERT INTO osm_mast VALUES ('mast', 'tower:type=>communication, operator=>TDF',"
    " ST_Transform(ST_SetSRID(ST_MakePoint(%s, %s), 4326), 3857))"
)


@pytest.fixture(scope="module")
def database():
    """The throwaway database with the made-up sites, sites.sql run on them."""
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
        with connection, connection.cursor() as cur:
            cur.execute(
                "CREATE EXTENSION IF NOT EXISTS hstore; CREATE EXTENSION IF NOT EXISTS unaccent;"
            )
            cur.execute(UPSTREAM_TABLES)
            run_file(cur, "distances")
            run_file(cur, "osm-objects")
            insert_sites(cur)
            cur.execute(MAST, (LON + 50 * METRE * 1.5, LAT + 40050 * METRE))
            cur.execute(
                """INSERT INTO power_plant VALUES
                   (%s, ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326), 3857))""",
                (POWER_PLANT, json.dumps(PLANT_SHAPE)),
            )
            cur.execute(
                "INSERT INTO power_plant SELECT 136, geometry FROM osm_object WHERE osm_id = 'w136'"
            )
            for name in SITE_FILES:
                run_file(cur, name)
        yield connection
    finally:
        connection.close()
        with admin.cursor() as cur:
            cur.execute(f"DROP DATABASE IF EXISTS {TEST_DATABASE}")
        admin.close()


def run_file(cur, name: str) -> None:
    cur.execute((SCHEMA / f"{name}.sql").read_text())


def insert_sites(cur) -> None:
    """The made-up sites into osm_object, as the loader marks them (osm_objects.py)."""
    for osm_id, tags, shape in SITES:
        found = osm_objects.what_it_is(tags, shape["type"])
        cur.execute(
            """INSERT INTO osm_object (osm_id, name, "is", site_key, tags, point, geometry)
               SELECT %s, %s, %s, %s, %s, ST_PointOnSurface(g), g
                 FROM (SELECT ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326), 3857) AS g) s""",
            (
                osm_id,
                tags.get("name"),
                found,
                osm_objects.site_key(tags),
                json.dumps(tags),
                json.dumps(shape),
            ),
        )


def kind_of(connection, osm_id: int) -> str | None:
    """The kind site_feature gives a site (None: not drawn on its own)."""
    with connection.cursor() as cur:
        cur.execute("SELECT kind FROM site_feature WHERE osm_id = %s", (osm_id,))
        row = cur.fetchone()
    return row[0] if row else None


def test_an_unnamed_site_s_override_applies(database):
    assert kind_of(database, OVERRIDDEN_UNNAMED) == "military_base"


def test_an_unnamed_plot_across_the_road_from_a_base_is_its_annex(database):
    assert kind_of(database, 102) == "military_base"
    # 570 m away: not its annex, a military area still.
    assert kind_of(database, 103) == "military_area"


def test_an_unnamed_area_of_a_training_ground_s_size_is_one(database):
    assert kind_of(database, 104) == "military_range"


def test_the_maginot_line_s_works_are_disused_a_barracks_named_after_him_is_not(
    database,
):
    assert kind_of(database, 105) == "military_disused"
    assert kind_of(database, 106) == "military_base"


def test_an_unnamed_plot_along_an_air_base_s_fence_is_its_piece_not_drawn(database):
    assert kind_of(database, 107) == "military_airfield"
    assert kind_of(database, 108) is None


def test_a_kind_only_likely_is_a_note_on_an_area_drawn_as_other_military(database):
    assert kind_of(database, LIKELY_DEPOT) == "military_area"
    with database.cursor() as cur:
        cur.execute(
            "SELECT tags->'site_note' FROM site_feature WHERE osm_id = %s",
            (LIKELY_DEPOT,),
        )
        assert cur.fetchone() == ("ammunition_depot",)
        # Its own icon and details, not an outline of the air base around it.
        cur.execute("SELECT part FROM site_tile WHERE osm_id = %s", (LIKELY_DEPOT,))
        assert cur.fetchone() == ("own_kind",)


def test_a_military_site_says_what_its_kind_comes_from(database):
    def reason(osm_id: int) -> tuple[bool, str | None]:
        """Whether it has a reason written by hand, and the rule's code."""
        with database.cursor() as cur:
            cur.execute(
                """SELECT tags ? 'site_why', tags->'site_basis'
                     FROM site_feature WHERE osm_id = %s""",
                (osm_id,),
            )
            return cur.fetchone()

    assert reason(OVERRIDDEN_UNNAMED) == (True, None)
    assert reason(102) == (False, "neighbour")
    assert reason(103) == (False, "unknown")
    assert reason(104) == (False, "size")
    assert reason(106) == (False, "tags")
    assert reason(114) == (False, "disused_works")
    assert reason(121) == (False, "around")


def made_base(connection, name: str) -> tuple[str, str] | None:
    """A made base's kind and its parts counted, by its name."""
    with connection.cursor() as cur:
        cur.execute(
            """SELECT b.kind, c.parts FROM site_made_base b
                 LEFT JOIN site_part_count c ON c.base_id = b.id WHERE b.name = %s""",
            (name,),
        )
        return cur.fetchone()


def test_every_made_base_says_its_kind_is_its_parts(database):
    with database.cursor() as cur:
        cur.execute("SELECT DISTINCT tags->'site_basis' FROM site_made_base")
        assert cur.fetchall() == [("inside",)]


def test_a_made_bases_name_is_in_its_tags_where_the_tiles_read_it(database):
    with database.cursor() as cur:
        cur.execute("SELECT name, tags->'name' FROM site_made_base")
        names = cur.fetchall()
    assert any(name for name, _ in names)
    assert all(name == tagged for name, tagged in names)


def test_works_of_one_place_make_one_base_named_after_it(database):
    found = made_base(database, "Testberg")
    assert found is not None and found[0] == "military_disused"


def test_plots_sharing_an_article_are_one_site_named_after_it_with_its_towers(database):
    found = made_base(database, "Émetteur de Test")
    assert found is not None
    kind, parts = found
    assert kind == "military_radio"
    assert "zone:3" in parts and "tower_communication@TDF:1" in parts


def test_a_fort_known_by_its_name_with_only_disused_works_is_a_ruin(database):
    assert kind_of(database, 114) == "military_disused"
    assert kind_of(database, 116) == "military_fort"


def test_a_ruin_is_disused_whatever_its_military_tag_says(database):
    assert kind_of(database, 119) == "military_disused"


def test_a_plain_bunker_in_a_site_in_use_is_part_of_it_an_old_work_is_not(database):
    assert kind_of(database, 121) == "military_range"
    assert kind_of(database, 122) == "military_disused"
    assert kind_of(database, 123) == "military_disused"


def test_a_guard_post_is_not_drawn_apart_nor_makes_its_area_an_office(database):
    assert kind_of(database, 124) is None
    assert kind_of(database, 125) == "military_area"


def test_a_kind_set_by_hand_holds_whatever_is_inside(database):
    assert kind_of(database, OVERRIDDEN_CLOSED) == "military_disused"


def test_the_garde_republicaine_and_the_riot_police_are_police(database):
    assert kind_of(database, 128) == "gendarmerie"
    assert kind_of(database, 129) == "police_national"


def test_a_tank_says_what_it_holds_or_that_it_isnt_known(database):
    assert [kind_of(database, tank) for tank in (130, 131, 132)] == [
        "storage_tank",
        "tank_unknown",
        None,
    ]


@pytest.mark.parametrize(
    ("written", "read"),
    [
        ("LNG", "lng"),
        ("propane;butane", "propane"),
        ("oilhttps://example.org/x", "oil"),
        ("unknown", None),
        ("", None),
    ],
)
def test_what_mappers_write_of_a_tank(database, written, read):
    with database.cursor() as cur:
        cur.execute("SELECT oim_tank_content(%s)", (written,))
        assert cur.fetchone() == (read,)


def test_what_stands_in_a_plant_is_the_plants(database):
    assert kind_of(database, 133) is None and kind_of(database, 134) is None
    with database.cursor() as cur:
        cur.execute(
            """SELECT layer, plant_id, what, content FROM site_plant_piece ORDER BY what"""
        )
        assert cur.fetchall() == [
            ("power_plant", POWER_PLANT, "silo", None),
            ("power_plant", POWER_PLANT, "storage_tank", "oil"),
        ]


def test_a_dam_and_a_tank_belong_to_the_infrastructure_layers(database):
    with database.cursor() as cur:
        cur.execute(
            "SELECT category FROM site_feature WHERE osm_id IN (130, 135) ORDER BY osm_id"
        )
        assert cur.fetchall() == [("oil_gas",), ("water",)]


def test_a_dam_that_is_a_power_plant_says_so(database):
    with database.cursor() as cur:
        cur.execute(
            """SELECT tags ? 'power_plant' FROM site_feature
                WHERE osm_id IN (135, 136) ORDER BY osm_id"""
        )
        assert cur.fetchall() == [(False,), (True,)]
