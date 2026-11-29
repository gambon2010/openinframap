"""Building numbers read from the background map's tiles (building_numbers/tiles.py)
and searched (search/buildings.py)."""

import gzip

import mapbox_vector_tile  # type: ignore[import-untyped]

from src.fork.building_numbers import tiles
from src.fork.background.buildings import tile_of

# A zoom 15 tile in Strasbourg.
X, Y = tile_of(7.75, 48.58)


def a_tile(features: list[dict]) -> bytes:
    """A zoom 15 tile holding these number points (tile coordinates, y down)."""
    layer = {"name": tiles.NUMBERS_LAYER, "features": features}
    return gzip.compress(mapbox_vector_tile.encode([layer], default_options={"y_coord_down": True}))


def numbers_point(building: int, properties: dict, at=(1000, 1000)) -> dict:
    return {"id": building, "geometry": f"POINT({at[0]} {at[1]})", "properties": properties}


def serve(monkeypatch, tile: bytes) -> None:
    monkeypatch.setattr(tiles.ARCHIVES, "tile", lambda z, x, y: (tile,) if (x, y) == (X, Y) else None)


def test_a_tiles_numbers_slivers_left_out(monkeypatch):
    serve(
        monkeypatch,
        a_tile(
            [
                numbers_point(7, {"prefix": "STR-NEU", "number": 12}),
                numbers_point(8, {"sliver": True}),
            ]
        ),
    )
    (found,) = tiles.tile_numbers(X, Y)
    assert (found.building, found.label) == (7, "STR-NEU-12")
    west, north = found.point
    assert 7.7 < west < 7.8 and 48.5 < north < 48.7


def test_no_map_no_numbers(monkeypatch):
    monkeypatch.setattr(tiles.ARCHIVES, "tile", lambda z, x, y: None)
    assert tiles.tile_numbers(X, Y) == []


def test_a_building_by_its_areas_prefix_and_number(monkeypatch):
    serve(
        monkeypatch,
        a_tile(
            [
                numbers_point(7, {"prefix": "STR-NEU", "number": 12}),
                numbers_point(9, {"prefix": "STR-GAR", "number": 12}),
            ]
        ),
    )
    box = (7.749, 48.579, 7.751, 48.581)
    assert tiles.building_numbered("STR-GAR", 12, box).building == 9
    assert tiles.building_numbered("STR-GAR", 13, box) is None


def test_a_buildings_number_found_by_its_id(monkeypatch):
    serve(monkeypatch, a_tile([numbers_point(7, {"prefix": "STR-NEU", "number": 12})]))
    # No outline in the tiles (only numbers here): the tile at the point is read.
    monkeypatch.setattr(tiles, "outline", lambda building, lon, lat: None)
    assert tiles.number_of(7, 7.75, 48.58).label == "STR-NEU-12"
    assert tiles.number_of(8, 7.75, 48.58) is None


def test_a_search_for_a_building_number():
    from src.fork.search.buildings import BUILDING_QUERY

    assert BUILDING_QUERY.match("str-neu-451").groups() == ("str", "neu", "451")
    assert BUILDING_QUERY.match("wis 47").groups() == ("wis", None, "47")
    assert BUILDING_QUERY.match("rue du ried") is None
    assert BUILDING_QUERY.match("strasbourg-12") is None
