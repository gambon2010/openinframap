"""search/nearby.py: a kind near a place, and the search's bounds ("in view")."""

import asyncio

import pytest

from src.fork.search import nearby
from src.fork.search.everything import inside
from src.fork.search.features import search_features
from src.fork.search.matching import within
from src.fork.search.places import search_places
from src.fork.search.stations import search_plants, search_substations
from src.fork.search.towers import search_towers
from src.fork.search.nearby import NearbyQuery, parse


def test_a_kind_near_a_place_in_french_and_english():
    assert parse("pharmacie près de Molsheim") == NearbyQuery("pharmacie", "Molsheim", None)
    assert parse("hospital near Colmar") == NearbyQuery("hospital", "Colmar", None)
    assert parse("gendarmerie à Sélestat") == NearbyQuery("gendarmerie", "Sélestat", None)
    assert parse("Hôpital autour de Strasbourg") == NearbyQuery("hopital", "Strasbourg", None)


def test_a_distance_typed_overrides_the_setting():
    assert parse("pharmacie à 5 km de Molsheim") == NearbyQuery("pharmacie", "Molsheim", 5.0)
    assert parse("hospital within 2,5 km of Colmar") == NearbyQuery("hospital", "Colmar", 2.5)
    # Further than "near" means anything: the farthest.
    assert parse("hospital within 900 km of Colmar").km == nearby.MAX_KM  # type: ignore[union-attr]


def test_a_name_alone_is_not_one():
    assert parse("rue de la gare") is None
    assert parse("molsheim") is None


def test_the_box_around_a_place_is_wider_in_longitude_further_north():
    assert nearby.degrees_around(111, 0) == 1.0
    assert nearby.degrees_around(111, 60) > 1.9


def test_in_view_keeps_what_is_inside_the_bounds():
    row = {"geometry": {"type": "Point", "coordinates": [7.49, 48.54]}}
    assert inside(row, (7.4, 48.5, 7.6, 48.6))
    assert not inside(row, (7.5, 48.5, 7.6, 48.6))


class RecordingDatabase:
    """A database that answers every table exists and finds nothing, keeping what it
    was asked."""

    def __init__(self) -> None:
        self.asked: list[tuple[str, dict]] = []

    async def execute(self, sql, params=None):
        self.asked.append((str(sql), params or {}))
        return self

    def scalar(self):
        return True

    def __iter__(self):
        return iter([])


@pytest.mark.parametrize(
    "search",
    [
        lambda db, bounds: search_features(db, "mairie", "fr", (7.75, 48.58), 10, bounds),
        lambda db, bounds: search_places(db, "mairie", "fr", 10, bounds),
        lambda db, bounds: search_substations(db, "mairie", "fr", 10, bounds),
        lambda db, bounds: search_plants(db, "mairie", "fr", 10, bounds),
        lambda db, bounds: search_towers(db, "23 marlenheim", 10, bounds),
    ],
)
def test_searches_ranked_by_importance_look_only_in_view(search):
    # Their best matches across France would leave out the one in view ("Mairie").
    database = RecordingDatabase()
    asyncio.run(search(database, (7.5, 48.5, 7.6, 48.56)))
    sql, params = database.asked[-1]
    assert "ST_MakeEnvelope(:west, :south, :east, :north, 4326)" in sql
    assert params["west"] == 7.5 and params["north"] == 48.56


def test_without_a_view_they_look_everywhere():
    assert within("geometry", 3857, None) == ("TRUE", {})
