"""Fork: walls that send a radio's signal on (src/fork/radio/walls.py, reflections.py), on
level ground made by the test."""

from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pytest
import shapely

from src.fork.radio import ground, picture, reflections, walls
from src.fork.radio.formula import Radio
from src.fork.terrain.elevations import TILE_PIXELS

# One terrain tile in Alsace, the radio in its middle.
BOX = ground.Box(13, 4272, 2827, 4272, 2827)
MIDDLE = TILE_PIXELS // 2
LONGITUDES, LATITUDES = ground.places_of_pixels(BOX, np.array([MIDDLE]), np.array([MIDDLE]))
EVERYWHERE = shapely.box(-180, -85, 180, 85)


def level(tower: tuple[slice, slice] | None = None, height: float = 100.0) -> ground.Grid:
    """Level ground, one tower on it."""
    standing = np.zeros((TILE_PIXELS, TILE_PIXELS), dtype=np.float32)
    if tower:
        standing[tower] = height
    return ground.Grid(BOX, np.zeros_like(standing), standing, standing > 0)


TOWER = (slice(MIDDLE - 100, MIDDLE - 92), slice(MIDDLE, MIDDLE + 8))  # 600 m north


def test_a_tower_s_top_is_apart_from_its_foot():
    found = walls.walls_in(level(TOWER))
    assert found.heights.min() < 12 and found.heights.max() > 80


def test_a_tower_has_the_same_wall_on_each_side():
    areas = walls.walls_in(level(TOWER)).areas.sum(axis=0)
    assert areas == pytest.approx([areas[0]] * 4, rel=0.01)
    # 8 pixels of about 6.3 m, 100 m high.
    assert areas[0] == pytest.approx(8 * 6.32 * 100, rel=0.02)


def test_houses_send_nothing_on():
    assert len(walls.walls_in(level(TOWER, height=12)).heights) == 0


def test_a_wall_is_seen_from_the_front_only():
    one = walls.Walls(np.array([0.0]), np.array([0.0]), np.array([10.0]), np.array([[100.0, 0, 0, 0]]))
    assert one.facing(np.array([0.0, 60.0, 180.0]))[:, 0] == pytest.approx([1, 0.5, 0])


def test_a_larger_wall_and_a_higher_frequency_send_more_on():
    small, large = reflections.gain_db(np.array([100.0, 1000.0]), 446)
    assert large - small == pytest.approx(10)
    assert reflections.gain_db(np.array([100.0]), 892)[0] - small == pytest.approx(6.02, abs=0.01)


def reflected(grid: ground.Grid) -> list[reflections.Reflection]:
    sender = reflections.Sender(Radio(float(LONGITUDES[0]), float(LATITUDES[0]), 446, 1.5, 1.5), 27.0, -116.0)
    with ThreadPoolExecutor(2) as threads:
        return reflections.reflections_of(sender, grid, EVERYWHERE, threads, lambda share: None)


def test_a_lit_tower_is_heard_on_the_radio_s_side():
    found = reflected(level(TOWER))
    assert found
    best = max(found, key=lambda each: each.margins.max())
    to_south, to_north = reflections.COUNT // 2, 0
    near = np.searchsorted(best.distances, 0.5)
    assert best.margins[to_south, near] > 0
    assert best.margins[to_north, near] < best.margins[to_south, near]


def test_nothing_tall_nothing_reflected():
    assert reflected(level()) == []


def test_two_equal_signals_add_up_to_three_decibels():
    power = picture.as_power(np.array([10.0, np.nan, -np.inf]))
    assert power == pytest.approx([10, 0, 0])
    assert 10 * np.log10(2 * power[0]) == pytest.approx(13.01, abs=0.01)
