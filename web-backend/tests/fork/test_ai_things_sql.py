"""What the AI programs' reading tools find (ai/things.py, kinds.py, areas.py) on a real
PostGIS: a throwaway database ("oimtest_things") with a few things in it. Skipped when no
database server is reachable (CI)."""

import asyncio
from contextlib import asynccontextmanager
from pathlib import Path

import asyncpg  # type: ignore[import-untyped]
import pytest
from sqlalchemy.ext.asyncio import create_async_engine

from src.fork.ai import things
from src.fork.ai.areas import area_named, circle
from src.fork.ai.kinds import MAP_KINDS, kinds_asked
from src.fork.ai.refusal import Refused

NAME = "oimtest_things"
SERVER = "postgresql://postgres:postgres@127.0.0.1:5432"
STRASBOURG = (48.58, 7.75)
SUBSTATION = next(kind for kind in MAP_KINDS if kind.name == "substation")

EXTENSIONS = "CREATE EXTENSION postgis; CREATE EXTENSION hstore; CREATE EXTENSION unaccent"
# The map's own, for the voltages (convert_integer to convert_voltage).
FUNCTIONS = (Path(__file__).parents[3] / "schema" / "functions.sql").read_text()
VOLTAGES = FUNCTIONS.partition("-- Convert a text integer")[2].partition("-- Get the nth")[0]
MADE = """
CREATE SCHEMA extra;
CREATE FUNCTION at(lat float, lon float) RETURNS geometry LANGUAGE sql AS
    $$ SELECT ST_Transform(ST_SetSRID(ST_MakePoint(lon, lat), 4326), 3857) $$;
CREATE TABLE substation (osm_id bigint, name text, voltage text, tags hstore,
    geometry geometry(Geometry, 3857));
INSERT INTO substation VALUES
    (1, 'Reichstett', '225000;63000', 'operator=>"Électricité de Strasbourg", ref=>""', at(48.65, 7.75)),
    (2, 'Marlenheim', '400000', 'operator=>RTE', at(48.62, 7.49)),
    (3, 'Graffenstaden', '63000', NULL, at(48.53, 7.71));
CREATE TABLE extra.departement (code text, name text);
INSERT INTO extra.departement VALUES ('67', 'Bas-Rhin'), ('86', 'Vienne');
CREATE TABLE extra.commune (code text, name text, geometry geometry(MultiPolygon, 3857));
INSERT INTO extra.commune
    SELECT code, name, ST_Multi(ST_Expand(at(lat, lon), 3000)) FROM (VALUES
        ('67447', 'Schiltigheim', 48.65, 7.75), ('67282', 'Marlenheim', 48.62, 7.49),
        ('38544', 'Vienne', 45.52, 4.87), ('86194', 'Poitiers', 46.58, 0.34),
        ('01001', 'Saint-Denis', 46.0, 5.3),
        ('93066', 'Saint-Denis', 48.93, 2.35)) AS c (code, name, lat, lon);
CREATE TABLE landmark (kind text, name text, metres real, geometry geometry(Point, 3857));
INSERT INTO landmark VALUES
    ('peak', 'Donon', 1009, at(48.65, 7.75)), ('peak', 'Champ du Feu', 1099, at(48.62, 7.49)),
    ('tower', 'Phare', 60, at(48.62, 7.49));
CREATE TABLE poi_kind_word (what text, fr text, en text);
CREATE TABLE site_kind_word (kind text, fr text, en text);
CREATE TABLE extra.radio_service_word (service text, fr text, en text);
INSERT INTO site_kind_word VALUES ('hospital', 'hôpital', 'hospital')
"""


@asynccontextmanager
async def database():
    try:
        server = await asyncpg.connect(f"{SERVER}/postgres", timeout=3)
    except (OSError, asyncpg.PostgresError, TimeoutError):
        pytest.skip("no database server")
    await server.execute(f"DROP DATABASE IF EXISTS {NAME}")
    await server.execute(f"CREATE DATABASE {NAME}")
    engine = create_async_engine(f"{SERVER}/{NAME}".replace("postgresql:", "postgresql+asyncpg:"))
    try:
        made = await asyncpg.connect(f"{SERVER}/{NAME}")
        try:
            for sql in (EXTENSIONS, f"--{VOLTAGES}", MADE):
                await made.execute(sql)
        finally:
            await made.close()
        async with engine.connect() as db:
            yield db
    finally:
        await engine.dispose()
        await server.execute(f"DROP DATABASE {NAME}")
        await server.close()


def names(answer: dict) -> list[str]:
    return [thing["name"] for thing in answer["shown"]]


def test_whats_around_a_point_nearest_first():
    async def run():
        async with database() as db:
            wanted = things.Wanted([SUBSTATION], circle(STRASBOURG, 30), centre=STRASBOURG)
            found = await things.around(db, wanted)
            assert found["total"] == 3
            assert names(found) == ["Graffenstaden", "Reichstett", "Marlenheim"]
            nearest = found["shown"][0]
            assert nearest["metres_away"] == pytest.approx(6300, abs=200)
            assert (nearest["lat"], nearest["lon"]) == (48.53, 7.71)
            # The total counts those not shown too.
            one = things.Wanted([SUBSTATION], circle(STRASBOURG, 30), centre=STRASBOURG, limit=1)
            assert (await things.around(db, one))["total"] == 3
            close = things.Wanted([SUBSTATION], circle(STRASBOURG, 7), centre=STRASBOURG)
            assert names(await things.around(db, close)) == ["Graffenstaden"]

    asyncio.run(run())


def test_only_this_voltage_or_these_words():
    async def run():
        async with database() as db:
            place = circle(STRASBOURG, 30)
            high = things.Wanted([SUBSTATION], place, min_kv=225, centre=STRASBOURG)
            assert names(await things.around(db, high)) == ["Reichstett", "Marlenheim"]
            named = things.Wanted([SUBSTATION], place, words="electricite", centre=STRASBOURG)
            assert names(await things.around(db, named)) == ["Reichstett"]
            pylon = next(kind for kind in MAP_KINDS if kind.name == "pylon")
            with pytest.raises(Refused, match="no voltage"):
                await things.around(db, things.Wanted([pylon], place, min_kv=63))

    asyncio.run(run())


def test_the_highest_peaks_first():
    async def run():
        async with database() as db:
            peak = next(kind for kind in MAP_KINDS if kind.name == "peak")
            found = await things.around(db, things.Wanted([peak], await area_named(db, "67")))
            assert names(found) == ["Champ du Feu", "Donon"]

    asyncio.run(run())


def test_what_is_known_of_a_thing_without_what_is_empty():
    async def run():
        async with database() as db:
            _, rows = await things.things(db, SUBSTATION, things.Wanted([], circle((48.65, 7.75), 1)))
            assert things.about(rows[0]) == {
                "osm_id": 1,
                "name": "Reichstett",
                "voltage": "225000;63000",
                "operator": "Électricité de Strasbourg",
            }

    asyncio.run(run())


def test_areas_by_name_or_number():
    async def run():
        async with database() as db:
            for name in ("Bas-Rhin", "bas-rhin", "67"):
                area = await area_named(db, name)
                assert area.said == "in the département Bas-Rhin (67)"
                assert (await things.around(db, things.Wanted([SUBSTATION], area)))["total"] == 2
            assert (await area_named(db, "67282")).said == "in Marlenheim (67282)"
            # A name both have is the département's, unless said otherwise.
            assert "département" in (await area_named(db, "Vienne")).said
            assert (await area_named(db, "commune Vienne")).said == "in Vienne (38544)"
            with pytest.raises(Refused, match=r"Saint-Denis \(01001\), Saint-Denis \(93066\)"):
                await area_named(db, "Saint-Denis")
            with pytest.raises(Refused, match="No French commune"):
                await area_named(db, "Atlantis")

    asyncio.run(run())


def test_kinds_by_our_names_or_the_search_boxs():
    async def run():
        async with database() as db:
            assert await kinds_asked(db, "Substations") == [SUBSTATION]
            (hospital,) = await kinds_asked(db, "hôpital")
            assert hospital.table == "site_feature" and hospital.parameters == {"kinds": ["hospital"]}
            assert await kinds_asked(db, "unicorn") == []

    asyncio.run(run())
