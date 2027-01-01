"""src/fork/indoor: buildings' interiors, each piece in the background map's building
it stands in."""

from shapely.geometry import Point

from src.fork.background.buildings import tile_of, to_degrees
from src.fork.indoor import inside_item, level_number, link
from src.fork.poi_card import CARD_COLUMNS


def test_a_piece_inside_a_building_is_in_it_one_outside_in_none():
    # One building filling the top-left quarter of a zoom 15 tile.
    tx, ty = tile_of(7.75, 48.58)
    square = {"type": "Polygon", "coordinates": [[[0, 0], [2048, 0], [2048, 2048], [0, 2048], [0, 0]]]}
    inside = to_degrees(Point(1000, 1000), tx, ty)
    outside = to_degrees(Point(3000, 3000), tx, ty)
    on_its_wall = to_degrees(Point(2048, 1000), tx, ty)
    found = link.buildings_of(
        {(tx, ty): [(1, inside), (2, outside), (3, on_its_wall)]},
        lambda x, y: [{"id": 42, "geometry": square}],
    )
    # A door on the wall is in it too.
    assert found == {1: 42, 3: 42}


def test_a_line_has_what_its_card_shows_when_known():
    row = {"osm_id": "n1", "name": "Paul", "what": "bakery", "lon": 7.7, "lat": 48.5}
    row |= dict.fromkeys(CARD_COLUMNS) | {"opening_hours": "24/7"}
    assert inside_item(row, "0") == {
        "osm_id": "n1",
        "name": "Paul",
        "what": "bakery",
        "levels": "0",
        "at": [7.7, 48.5],
        "details": {"opening_hours": "24/7"},
    }


def test_floors_written_as_people_write_them():
    assert level_number(1.0) == 1
    assert level_number(-2.0) == -2
    assert level_number(0.5) == 0.5
