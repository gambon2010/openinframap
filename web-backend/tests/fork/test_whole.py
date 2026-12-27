"""background/whole.py: a street, road or railway whole from a click on a piece of it;
ground_length.py: how long it is."""

import pytest
from starlette.applications import Starlette
from starlette.testclient import TestClient

from src.fork.background import whole
from src.fork.background.ground_length import ground_length

# At 48° north: 0.01 degree of longitude, and what 20 m of latitude is.
HUNDREDTH_M = 744.9
TWENTY_METRES = 0.00018


def lines(*coordinates) -> dict:
    return {"type": "MultiLineString", "coordinates": coordinates}


def test_a_street_is_as_long_as_its_pieces():
    street = lines([[7.00, 48], [7.01, 48]], [[7.01, 48], [7.02, 48]])
    assert ground_length(street) == pytest.approx(2 * HUNDREDTH_M, rel=0.01)


def test_two_carriageways_count_once():
    north = 48 + TWENTY_METRES
    dual = lines([[7.00, 48], [7.01, 48]], [[7.01, north], [7.00, north]])
    assert ground_length(dual) == pytest.approx(HUNDREDTH_M, rel=0.01)


def test_two_stretches_apart_count_both():
    apart = lines([[7.00, 48], [7.01, 48]], [[7.00, 48.1], [7.01, 48.1]])
    assert ground_length(apart) == pytest.approx(2 * HUNDREDTH_M, rel=0.01)


def test_a_bridge_s_outline_has_no_length():
    outline = {"type": "Polygon", "coordinates": [[[7, 48], [7.01, 48], [7.01, 48.01], [7, 48]]]}
    assert ground_length(outline) == 0
    both = {"type": "GeometryCollection", "geometries": [outline, lines([[7.00, 48], [7.01, 48]])]}
    assert ground_length(both) == pytest.approx(HUNDREDTH_M, rel=0.01)


def test_only_numbers_france_has_once_are_taken_wherever_they_are():
    # A railway line's code; a road's by what its number is (the database tells).
    assert "WHEN true THEN 0" in whole.number_query("railway", "115000")
    assert whole.UNIQUE_ROAD in whole.number_query("road", "D 1")
    # A name alone may be another line's too.
    by_name = whole.number_query("railway", "")
    assert "WHEN false THEN 0" in by_name and "name = :name" in by_name


@pytest.mark.parametrize(
    "asked",
    [
        "kind=street&name=Rue",  # where?
        "kind=street&lon=7&lat=48",  # which?
        "kind=planet&name=Mars&lon=7&lat=48",
        "kind=street&name=Rue&lon=here&lat=48",
    ],
)
def test_an_incomplete_question_is_refused(asked):
    client = TestClient(Starlette(routes=whole.routes))
    assert client.get(f"/background/whole?{asked}").status_code == 400
