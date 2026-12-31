"""src/fork/radio: a radio's reach on made-up ground, its picture, and how it's asked for."""

import io
import threading
import time
from dataclasses import replace

import numpy as np
import pytest
import shapely
from PIL import Image

from src.fork.radio import computations, directions, formula, ground, link, picture, reach, reflections
from src.fork.terrain import obstacles

HERE = (7.5, 48.5)
WALKIE_TALKIE = reach.Station(formula.Radio(*HERE, 446, 1.5, 1.5), 0.5, 0, -116)
EVERYWHERE = shapely.box(-180, -85, 180, 85)
GROUND_ONLY = directions.Surroundings(None, EVERYWHERE)

compiled = pytest.mark.skipif(
    not formula.LIBRARY.exists(), reason="not compiled here (src/fork/radio/native/build.sh)"
)


class MadeUp:
    """Ground given by a function of the place, trees everywhere if `trees`."""

    def __init__(self, height, trees=0.0):
        self.height, self.trees = height, trees

    def ground_at(self, longitudes, latitudes):
        return self.height(longitudes, latitudes).astype(np.float32)

    def standing_at(self, longitudes, latitudes):
        return np.full(longitudes.shape, self.trees, dtype=np.float32)


def on(monkeypatch, height, trees=0.0):
    monkeypatch.setattr(directions, "read_grid", lambda *asked: MadeUp(height, trees))


def flat(longitudes, latitudes):
    return np.zeros(longitudes.shape)


def no_terrain(longitudes, latitudes):
    return np.full(longitudes.shape, np.nan)


def found(station=WALKIE_TALKIE, surroundings=GROUND_ONLY):
    return reach.reach_of(station, surroundings, False, lambda share: None)


def test_directions_go_round_from_the_north():
    longitudes, latitudes = directions.places_around(HERE, np.array([0.0, 10.0]), directions.COUNT)
    assert (longitudes[:, 0] == pytest.approx(7.5)) and (latitudes[:, 0] == pytest.approx(48.5))
    quarter = directions.COUNT // 4
    assert latitudes[0, 1] == pytest.approx(48.5 + 10 / 111.195, abs=1e-4)
    assert longitudes[0, 1] == pytest.approx(7.5)
    assert longitudes[quarter, 1] > 7.6
    assert latitudes[2 * quarter, 1] < 48.42


@pytest.mark.parametrize("kilometres", [5, 30, 42, 100])
def test_the_distances_go_on_from_one_ring_to_the_next(monkeypatch, kilometres):
    on(monkeypatch, flat)
    around, _ = directions.read_directions(HERE, kilometres, GROUND_ONLY, lambda share: None)
    distances = around.distances
    assert distances[0] == 0 and distances[-1] == pytest.approx(kilometres)
    assert (np.diff(distances) > 0.02).all() and (np.diff(distances) < 0.051).all()


def test_trees_only_where_the_terrain_is_bare_and_not_at_the_antenna(monkeypatch):
    on(monkeypatch, flat, trees=15)
    west = directions.Surroundings(obstacles.Heights(), shapely.box(0, 40, HERE[0], 55))
    around, _ = directions.read_directions(HERE, 5, west, lambda share: None)
    quarter = directions.COUNT // 4
    assert (around.standing[quarter, 5:] == 0).all()  # eastwards
    assert (around.standing[3 * quarter, 5:] == 15).all()
    assert around.standing[3 * quarter, 0] == around.standing[3 * quarter, 1] == 0


@compiled
def test_round_on_flat_ground_and_further_with_a_mast(monkeypatch):
    on(monkeypatch, flat)
    low = found()
    ends = (low.margins >= 0).sum(axis=1)
    assert ends.max() - ends.min() <= 2
    mast = found(replace(WALKIE_TALKIE, radio=replace(WALKIE_TALKIE.radio, antenna_m=30)))
    assert picture.heard_km(mast) > 2 * picture.heard_km(low)


@compiled
def test_a_ridge_casts_a_shadow(monkeypatch):
    def ridge_to_the_east(longitudes, latitudes):
        return np.where(abs(longitudes - 7.52) < 0.002, 150.0, 0.0)

    on(monkeypatch, ridge_to_the_east)
    near, _ = reach.reach_within(WALKIE_TALKIE, 5, GROUND_ONLY, lambda share: None)
    margins, quarter = near.margins, directions.COUNT // 4
    at = int(np.searchsorted(near.distances, 3))
    assert margins[quarter, at] < margins[3 * quarter, at] - 5


@compiled
def test_said_when_the_terrain_ends_where_it_is_heard(monkeypatch):
    def ends_at(longitude):
        return lambda longitudes, latitudes: np.where(longitudes > longitude, np.nan, 0.0)

    on(monkeypatch, ends_at(7.505))
    cut = found()
    assert cut.cut_short
    assert np.isnan(cut.margins[directions.COUNT // 4, -1])
    on(monkeypatch, flat)
    assert not found().cut_short


def made_up_reach(margins_by_km):
    """The same in every direction."""
    distances = np.arange(0, 10.01, 0.1)
    margins = np.tile(np.array([margins_by_km(d) for d in distances]), (directions.COUNT, 1))
    return reach.Reach(WALKIE_TALKIE, distances, margins)


def test_the_picture_and_the_ground_covered():
    disc = picture.picture_of(made_up_reach(lambda d: 30 if d < 2 else 15 if d < 4 else -5))
    assert disc.km2["strong"] == pytest.approx(np.pi * 2**2, rel=0.05)
    assert disc.km2["usable"] == pytest.approx(np.pi * (4**2 - 2**2), rel=0.05)
    assert disc.km2["limit"] == 0
    west, south, east, north = disc.bounds
    assert west < HERE[0] < east and south < HERE[1] < north
    image = Image.open(io.BytesIO(disc.png)).convert("RGBA")
    middle = disc.pixels // 2
    assert image.getpixel((middle, middle)) == (*picture.STEPS[-1].colour, 255)
    assert image.getpixel((0, 0))[3] == 0


def test_a_direction_shows_on_its_side():
    whole = made_up_reach(lambda d: 30.0)
    whole.margins[directions.COUNT // 2 :] = -10  # nothing to the west
    drawn = picture.picture_of(whole)
    image = Image.open(io.BytesIO(drawn.png)).convert("RGBA")
    middle, quarter = drawn.pixels // 2, drawn.pixels // 4
    assert image.getpixel((middle + quarter, middle))[3] == 255
    assert image.getpixel((middle - quarter, middle))[3] == 0


def wait_for(condition):
    end = time.monotonic() + 5
    while not condition() and time.monotonic() < end:
        time.sleep(0.01)
    assert condition()


def test_a_question_is_computed_once_and_kept():
    kept, times = computations.Computations(), []

    def compute(progress):
        times.append(1)
        progress(0.5)
        return "the answer"

    asked = kept.ask("a", compute)
    wait_for(lambda: asked.result)
    assert kept.ask("a", compute).result == "the answer"
    assert len(times) == 1


def test_a_computation_nobody_waits_for_stops(monkeypatch):
    monkeypatch.setattr(computations, "FORGOTTEN_AFTER", 0.05)
    kept, stopped = computations.Computations(), threading.Event()

    def compute(progress):
        try:
            while True:
                progress(0.1)
                time.sleep(0.01)
        except computations.NotWanted:
            stopped.set()
            raise

    kept.ask("a", compute)
    assert stopped.wait(5)
    wait_for(lambda: "a" not in kept.known)


def test_a_failure_is_said_and_the_next_one_still_runs():
    kept = computations.Computations()

    def fails(progress):
        raise ValueError

    asked = kept.ask("a", fails)
    wait_for(lambda: asked.failed)
    after = kept.ask("b", lambda progress: "fine")
    wait_for(lambda: after.result)


def test_places_are_the_grids_own():
    # Read at a pixel's middle, the picture's rows are the map's.
    _, latitudes = picture.pixel_places((7.0, 48.0, 8.0, 49.0), 1000)
    _, rows = ground.world_pixels(np.zeros(len(latitudes)), latitudes, 10)
    assert np.diff(rows) == pytest.approx(np.diff(rows)[0], rel=1e-6)


def linked(monkeypatch, height, to, trees=0.0):
    monkeypatch.setattr(link, "read_grid", lambda *asked: MadeUp(height, trees))
    return link.link_to(WALKIE_TALKIE, *to, GROUND_ONLY, lambda share: None)


@compiled
def test_a_link_agrees_with_the_reach_there(monkeypatch):
    on(monkeypatch, flat)
    whole = found()
    to = directions.places_at(HERE, np.array([[3.0]]), np.array([[90.0]]))
    between = linked(monkeypatch, flat, [float(each[0, 0]) for each in to])
    column = np.argmin(abs(whole.distances - 3))
    assert between.margin_db == pytest.approx(whole.margins[directions.COUNT // 4, column], abs=0.5)
    assert between.clear_margin_db > between.margin_db


@compiled
def test_a_link_next_to_the_radio_is_clear_and_none_without_terrain(monkeypatch):
    near = linked(monkeypatch, flat, (HERE[0] + 0.001, HERE[1]))
    assert near.margin_db == near.clear_margin_db
    assert linked(monkeypatch, no_terrain, (HERE[0] + 0.05, HERE[1])) is None


def test_a_link_is_no_longer_than_a_reach(monkeypatch):
    with pytest.raises(link.TooFar):
        linked(monkeypatch, flat, (HERE[0] + 3, HERE[1]))


def test_the_wall_heard_from_is_said_only_where_nothing_else_is_heard():
    """A radio heard to 2 km, a tower 3 km east heard to 1 km all around it."""
    tower = tuple(
        float(each[0, 0]) for each in directions.places_at(HERE, np.array([[3.0]]), np.array([[90.0]]))
    )
    distances = np.arange(0, 1.01, 0.05)
    sent = reflections.Reflection(*tower, 40.0, distances, np.full((180, len(distances)), 5.0))
    heard = replace(made_up_reach(lambda d: 20 if d < 2 else -50), reflections=[sent])
    drawn = picture.picture_of(heard)
    assert drawn.wall_heard_at(*tower) == tower
    assert drawn.wall_heard_at(*HERE) is None
    assert drawn.wall_heard_at(0, 0) is None
    assert drawn.km2["reflected"] == pytest.approx(np.pi, rel=0.1)
