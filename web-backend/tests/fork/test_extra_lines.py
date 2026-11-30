"""Agence ORE's lines from their tile file (extra_lines.py): a copy's whole shape
joined from its zoom 14 tiles."""

import gzip

import mapbox_vector_tile  # type: ignore[import-untyped]
from shapely.geometry import shape

from src.fork import extra_lines
from src.fork.background.buildings import tile_of

# A zoom 14 tile in Strasbourg, and the one east of it.
X, Y = tile_of(7.75, 48.58, extra_lines.LINES_ZOOM)


def a_tile(line: str, feature_id: int = 7) -> bytes:
    """A tile with one line of the extra_power_line layer (tile coordinates, y down)."""
    layer = {"name": "extra_power_line", "features": [{"id": feature_id, "geometry": line, "properties": {}}]}
    return gzip.compress(mapbox_vector_tile.encode([layer], default_options={"y_coord_down": True}))


def serve(monkeypatch, tiles: dict[tuple[int, int], bytes]) -> None:
    monkeypatch.setattr(extra_lines, "lines_tile_data", lambda z, x, y: tiles.get((x, y)))


def test_a_line_across_two_tiles_joined_into_one(monkeypatch):
    # Each tile holds its piece a little past its edge (4096), as tippecanoe cuts them.
    serve(
        monkeypatch,
        {
            (X, Y): a_tile("LINESTRING(1000 2000, 4200 2000)"),
            (X + 1, Y): a_tile("LINESTRING(-100 2000, 1000 2000)"),
        },
    )
    found = extra_lines.whole_line("extra_power_line", 7, 7.75, 48.58)
    line = shape(found)
    assert line.geom_type == "LineString"
    # From 1000 in the first tile to 1000 in the next: 1.24 tiles' width.
    tile_width = 360 / 2**extra_lines.LINES_ZOOM
    assert abs(line.length - (4096 - 1000 + 1000) / 4096 * tile_width) < tile_width / 1000


def test_another_lines_pieces_left_out(monkeypatch):
    serve(monkeypatch, {(X, Y): a_tile("LINESTRING(1000 2000, 2000 2000)", feature_id=8)})
    assert extra_lines.whole_line("extra_power_line", 7, 7.75, 48.58) is None
