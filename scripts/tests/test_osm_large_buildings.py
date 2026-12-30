"""scripts/osm_large_buildings.py: which buildings may be a depot."""

import json

import pytest
from osm_large_buildings import large_buildings, square_metres

# 0.001° at Strasbourg's latitude: about 111 m north to south, 74 m east to west.
WIDE = [[7.75, 48.5], [7.751, 48.5], [7.751, 48.501], [7.75, 48.501], [7.75, 48.5]]
SMALL = [[7.75, 48.5], [7.7501, 48.5], [7.7501, 48.5001], [7.75, 48.5001], [7.75, 48.5]]


def line(ring: list, building: str = "yes") -> bytes:
    tags = {"@type": "way", "@id": 7, "building": building}
    geometry = {"type": "Polygon", "coordinates": [ring]}
    return json.dumps({"properties": tags, "geometry": geometry}).encode()


def test_the_area_in_square_metres():
    assert square_metres(
        {"type": "Polygon", "coordinates": [WIDE]}
    ) == pytest.approx(8155, rel=0.01)  # fmt: skip
    both = {"type": "MultiPolygon", "coordinates": [[WIDE], [WIDE]]}
    assert square_metres(both) == pytest.approx(16310, rel=0.01)


def test_the_large_ones_that_may_be_a_depot():
    lines = [line(WIDE, "warehouse"), line(SMALL, "warehouse"), line(WIDE, "school")]
    ((osm_id, area, shape),) = large_buildings(lines)
    assert (osm_id, json.loads(shape)["type"]) == ("w7", "Polygon")
    assert area == pytest.approx(8155, rel=0.01)
