"""schema/fork/poi.sql's rules, which the search and a building's "What's inside"
share: what a point of interest is, and what's left out. On the real database (the
rules are SQL), opt-in like test_answers.py:

    OIM_TEST_REAL_DB=1 uv run pytest tests/fork/test_poi_sql.py
"""

from __future__ import annotations

import asyncio
import json
import os

import asyncpg  # type: ignore[import-untyped]
import pytest

pytestmark = pytest.mark.skipif(
    os.environ.get("OIM_TEST_REAL_DB") != "1", reason="opt-in: OIM_TEST_REAL_DB=1"
)

DB_URL = os.environ.get("OIM_TEST_DB_URL", "postgresql://osm:osm@localhost:5432/osm")


def ask(sql: str, *values: object) -> object:
    """One value from the database."""

    async def fetched() -> object:
        connection = await asyncpg.connect(DB_URL)
        try:
            return await connection.fetchval(sql, *values)
        finally:
            await connection.close()

    return asyncio.run(fetched())


def what(tags: dict) -> object:
    return ask("SELECT oim_poi_what($1::jsonb)", json.dumps(tags))


def test_what_a_point_of_interest_is():
    assert what({"shop": "bakery", "name": "Paul"}) == "bakery"
    assert what({"amenity": "toilets"}) == "toilets"
    # A room: what its tags say, else nothing (its room=* is just "shop" or "yes").
    assert what({"shop": "newsagent", "room": "shop"}) == "newsagent"
    assert what({"room": "yes", "name": "Hall 4"}) is None


def test_left_out_the_fittings_car_parks_and_boards():
    for kind in ("elevator", "parcel_locker", "bench", "parking", "information"):
        assert ask("SELECT oim_poi_left_out($1)", kind), kind
    for kind in ("bakery", "atm", "toilets", "restaurant"):
        assert not ask("SELECT oim_poi_left_out($1)", kind), kind


def test_the_kind_words_have_no_gaps():
    # Both languages for every kind given words.
    assert ask("SELECT count(*) FROM poi_kind_word WHERE fr = '' OR en = ''") == 0
    assert ask("SELECT count(*) FROM poi_kind_word") >= 100


def test_named_rooms_are_searched_with_their_building_and_floor():
    # The interiors' rooms, halls and corridors (spec 10.104): "Salle 204", "Quai 3".
    assert ask("SELECT count(*) FROM search_poi WHERE what = 'room'") > 1000
    assert (
        ask(
            "SELECT count(*) FROM search_poi"
            " WHERE what = 'room' AND building IS NOT NULL AND floor IS NOT NULL"
        )
        > 100
    )
    # A shop mapped as a room is found once, as the shop.
    assert ask("SELECT count(*) - count(DISTINCT osm_id) FROM search_poi") == 0


def family(tags: dict) -> object:
    return ask("SELECT oim_poi_family(oim_poi_what($1::jsonb), $1::jsonb)", json.dumps(tags))


def test_the_families_drawn():
    assert family({"shop": "bakery"}) == "food"
    assert family({"amenity": "restaurant"}) == "eat"
    assert family({"craft": "plumber"}) == "service"
    # Any shop is one, even of a kind never met; an empty one isn't.
    assert family({"shop": "never_met"}) == "shop"
    assert family({"shop": "vacant"}) is None
    assert family({"amenity": "school"}) is None


def test_what_critical_sites_draw_is_not_drawn_again():
    assert (
        ask(
            "SELECT count(*) FROM shop s JOIN site_feature f"
            " ON f.osm_id = oim_imposm_id(s.osm_id) AND f.geometry && s.geometry"
        )
        == 0
    )


def test_hours_have_the_date_they_were_checked_and_their_departement():
    assert ask("SELECT count(*) FROM shop WHERE hours_checked IS NOT NULL") > 10_000
    assert ask("SELECT count(*) FROM shop WHERE opening_hours <> '' AND department IS NULL") < 1000


def test_an_address_is_more_than_a_number():
    def address(tags: dict) -> object:
        return ask("SELECT oim_poi_street_address($1::jsonb)", json.dumps(tags))

    assert address({"addr:housenumber": "36", "addr:street": "Rue Haute"}) == "36 Rue Haute"
    assert address({"addr:housenumber": "2", "addr:place": "Le Bourg"}) == "2 Le Bourg"
    assert address({"addr:housenumber": "36"}) is None
