"""src/fork/radio: the ground around a radio and what stands on it (ground.py, clutter.py)."""

import numpy as np
import pytest
import shapely

from src.fork.radio import clutter, ground
from src.fork.terrain import elevations, obstacles

HERE = (4247, 2817)  # a terrain tile near Strasbourg, zoom 13
PART = clutter.PART_PIXELS


def tile(*things):
    """A background tile holding these (shape, what stands)."""
    shapes = [shape for shape, _ in things]
    return obstacles.TileShapes(shapes, [standing for _, standing in things], shapely.STRtree(shapes))


@pytest.fixture
def background(tmp_path, monkeypatch):
    """One background tile, the terrain tile's top left one; counts the readings."""
    tiles = {}
    read = []

    def read_tile(x, y):
        read.append((x, y))
        return tiles.get((x, y))

    monkeypatch.setattr(obstacles, "read_tile", read_tile)
    monkeypatch.setattr(clutter, "RADIO_DIR", tmp_path)
    clutter.square.cache_clear()
    yield tiles, read, tmp_path
    clutter.square.cache_clear()


def first_part(x, y):
    return x * clutter.PARTS, y * clutter.PARTS


def test_trees_and_buildings_on_their_pixels(background):
    tiles, _, _ = background
    half = obstacles.EXTENT / 2
    tiles[first_part(*HERE)] = tile(
        (shapely.box(0, 0, half, half), obstacles.Standing("trees", None)),
        (shapely.box(half, 0, 2 * half, half), obstacles.Standing("building", 12.5)),
        (shapely.box(0, half, half, 2 * half), obstacles.Standing("building", None)),
    )
    metres = clutter.in_metres(clutter.square(*HERE, "v1"), obstacles.Heights(trees=20, buildings=6))
    middle = PART // 2
    assert (metres[:middle, :middle] == 20).all()
    assert (metres[:middle, middle:PART] == 12.5).all()
    assert (metres[middle:PART, :middle] == 6).all()
    assert (metres[middle:PART, middle:PART] == 0).all()
    assert (metres[PART:, :] == 0).all()


def test_the_tallest_of_two_parts_at_one_place(background):
    tiles, _, _ = background
    whole = shapely.box(0, 0, obstacles.EXTENT, obstacles.EXTENT)
    tower = shapely.box(0, 0, obstacles.EXTENT / 4, obstacles.EXTENT / 4)
    tiles[first_part(*HERE)] = tile(
        (whole, obstacles.Standing("building", 40)), (tower, obstacles.Standing("building", 142, base=40))
    )
    metres = clutter.in_metres(clutter.square(*HERE, "v1"), obstacles.Heights())
    assert metres[0, 0] == 142
    assert metres[PART - 1, PART - 1] == 40


def test_a_square_is_read_once_until_the_background_map_changes(background):
    tiles, read, folder = background
    tiles[first_part(*HERE)] = tile((shapely.box(0, 0, 4096, 4096), obstacles.Standing("building", 9)))
    first = clutter.square(*HERE, "v1")
    readings = len(read)
    clutter.square.cache_clear()
    assert (clutter.square(*HERE, "v1") == first).all()
    assert len(read) == readings
    clutter.square(*HERE, "v2")
    assert len(read) == 2 * readings
    clutter.remove_older("v2")
    assert [f.name for f in folder.iterdir()] == ["v2"]


def test_the_grid_read_at_places(background, monkeypatch):
    tiles, _, _ = background
    tiles[first_part(*HERE)] = tile((shapely.box(0, 0, 4096, 4096), obstacles.Standing("building", 9)))
    slope = np.tile(np.arange(elevations.TILE_PIXELS, dtype=np.float32), (elevations.TILE_PIXELS, 1))
    monkeypatch.setattr(ground, "neighbour", lambda z, x, y, version: slope if (x, y) == HERE else None)
    box = ground.Box(13, HERE[0], HERE[1], HERE[0] + 1, HERE[1])
    grid = ground.read_grid(box, obstacles.Heights())
    lon, lat = place(HERE[0] + 100.75 / 512, HERE[1] + 10.5 / 512)
    assert grid.ground_at(lon, lat)[0] == pytest.approx(100.25, abs=0.01)
    assert grid.standing_at(lon, lat)[0] == 9
    # No terrain in the next tile.
    assert np.isnan(grid.ground_at(*place(HERE[0] + 1.5, HERE[1] + 0.5))[0])
    assert ground.read_grid(box, None).standing_at(lon, lat)[0] == 0


def place(x, y):
    """The longitude and latitude of a place in zoom 13's tiles."""
    lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * y / 2**13))))
    return np.array([x / 2**13 * 360 - 180]), np.array([lat])


def test_the_places_are_the_terrain_readers_own():
    columns, rows = ground.world_pixels(np.array([7.752]), np.array([48.582]), 13)
    assert (columns[0], rows[0]) == pytest.approx(elevations.tile_position(7.752, 48.582, 13))


def test_the_squares_under_a_coarser_grid():
    box = ground.Box(12, 10, 20, 10, 20)
    assert ground.squares_of(box) == [(20, 40), (21, 40), (20, 41), (21, 41)]


def test_making_the_squares_can_be_stopped(background, monkeypatch):
    monkeypatch.setattr(clutter, "WORTH_PROCESSES", 1)
    monkeypatch.setattr(clutter, "PROCESSES", 1)

    def stop(share):
        raise InterruptedError

    with pytest.raises(InterruptedError):
        clutter.prepare([(0, 0), (1, 0), (2, 0)], stop)
