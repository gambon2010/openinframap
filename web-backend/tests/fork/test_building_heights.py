"""src/fork/background_build/building_heights.py: IGN's buildings made into the small
file the background map's build reads (tools/basemap: HeightFile.java, tested on the
same sample file)."""

import sqlite3
from pathlib import Path

import numpy as np
import shapely
from rasterio.warp import transform  # type: ignore[import-untyped]

from src.fork.background_build import building_heights
from src.fork.background_build.building_heights import Buildings, from_first, grid_of, outlines, read, write

SAMPLE = Path(__file__).parents[3] / "tools/basemap/src/test/resources/two.heights"


def square(west: int, south: int, side: int) -> list[tuple[int, int]]:
    return [
        (west, south),
        (west + side, south),
        (west + side, south + side),
        (west, south + side),
        (west, south),
    ]


def buildings(squares: list[list[tuple[int, int]]], heights: list[float]) -> Buildings:
    sizes = [len(s) for s in squares]
    return Buildings(
        np.array([p for s in squares for p in s], dtype=np.int64),
        np.concatenate([[0], np.cumsum(sizes)]),
        np.array(heights),
    )


# Two side by side, the second over two cells (their edge at 7.752°).
TWO = buildings([square(7_750_100, 48_580_100, 300), square(7_751_900, 48_580_100, 300)], [12.3, 30.0])


def test_the_sample_the_map_s_build_is_tested_on(tmp_path):
    out = tmp_path / "two.heights"
    write(TWO, out)
    assert out.read_bytes() == SAMPLE.read_bytes()


def test_a_building_is_in_each_cell_it_touches():
    grid = grid_of(TWO)
    assert (grid.west, grid.south, grid.columns, grid.rows) == (3875, 24290, 2, 1)
    assert grid.starts.tolist() == [0, 2, 3] and grid.entries.tolist() == [0, 1, 1]


def test_a_building_too_long_is_left_out(tmp_path):
    both = buildings([square(7_000_000, 48_000_000, 40_000), square(7_750_100, 48_580_100, 300)], [9.0, 5.0])
    kept = building_heights.without_giants(both, from_first(both))
    assert kept.heights.tolist() == [5.0] and kept.first.tolist() == [0, 5]
    assert kept.vertices[0].tolist() == [7_750_100, 48_580_100]


def test_a_multipolygon_is_a_building_per_piece():
    xs, ys = transform("EPSG:4326", "EPSG:2154", [7.75, 7.76], [48.58, 48.58])
    pieces = shapely.MultiPolygon([shapely.box(x, y, x + 10, y + 10) for x, y in zip(xs, ys)])
    found = outlines(np.array([pieces]), np.array([8.0]))
    assert found.heights.tolist() == [8.0, 8.0] and found.first.tolist() == [0, 5, 10]
    assert abs(found.vertices[:5, 0].min() - 7_750_000) <= 10
    assert abs(found.vertices[5:, 1].min() - 48_580_000) <= 10


def test_only_buildings_that_stand_with_a_height(tmp_path):
    x, y = (v[0] for v in transform("EPSG:4326", "EPSG:2154", [7.75], [48.58]))
    wkb = shapely.to_wkb(shapely.MultiPolygon([shapely.box(x, y, x + 10, y + 10)]))
    # A GeoPackage geometry with a box of four numbers in its header.
    blob = b"GP\x00\x03" + bytes(4) + bytes(32) + wkb
    rows = [(11.5, "En service"), (None, "En service"), (0.0, "En service"), (20.0, "En projet")]
    gpkg = tmp_path / "x.gpkg"
    with sqlite3.connect(gpkg) as db:
        db.execute("CREATE TABLE batiment (geometrie BLOB, hauteur REAL, etat_de_l_objet TEXT)")
        db.executemany("INSERT INTO batiment VALUES (?, ?, ?)", [(blob, *row) for row in rows])
    assert read(gpkg).heights.tolist() == [11.5]
