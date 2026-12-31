"""src/fork/radio/formula: the losses along a direction, against Py1812, the Python version
by the author of the ITU's own reference (github.com/eeveetza/Py1812: its losses for these
made-up paths are in data/radio-reference-paths.json)."""

import json
import math
from pathlib import Path

import numpy as np
import pytest

from src.fork.radio import formula

pytestmark = pytest.mark.skipif(
    not formula.LIBRARY.exists(), reason="not compiled here (src/fork/radio/native/build.sh)"
)

REFERENCE = json.loads((Path(__file__).parent / "data" / "radio-reference-paths.json").read_text())
KM_PER_DEGREE = 6371 * math.pi / 180
FREE_SPACE_1KM_1GHZ = 92.45  # dB


def northwards(kilometres, ground, standing=0.0):
    """A direction due north of 48° N, 7° E, its points evenly spaced."""
    ground = np.asarray(ground, dtype=float)
    distances = np.linspace(0, kilometres, len(ground))
    return formula.Direction(
        distances,
        np.full(len(ground), 7.0),
        48 + distances / KM_PER_DEGREE,
        ground,
        ground + np.asarray(standing, dtype=float),
    )


def radio(frequency_mhz=446.0, antenna_m=10.0, listener_m=1.5):
    return formula.Radio(7.0, 48.0, frequency_mhz, antenna_m, listener_m)


@pytest.mark.parametrize("path", REFERENCE, ids=lambda p: f"{p['kilometres']} km")
def test_the_reference_losses(path):
    direction = northwards(path["kilometres"], path["ground"], path["standing"])
    losses = formula.losses_along(
        radio(path["frequency_mhz"], path["antenna_m"], path["listener_m"]), direction
    )
    assert losses[-1] == pytest.approx(path["loss"], abs=0.001)


def test_in_clear_view_only_the_distance_counts():
    # Two masts over flat ground: the loss of empty space.
    losses = formula.losses_along(radio(2400, 200, 200), northwards(5, np.zeros(101)))
    assert losses[-1] == pytest.approx(FREE_SPACE_1KM_1GHZ + 20 * math.log10(5 * 2.4), abs=0.3)


def test_nothing_said_nearer_than_the_formula_goes():
    losses = formula.losses_along(radio(), northwards(1, np.zeros(101)))
    assert np.isnan(losses[:25]).all()
    assert not np.isnan(losses[25:]).any()


def test_a_ridge_and_a_building_weaken_what_is_behind_them():
    flat = np.zeros(201)
    ridge, building = flat.copy(), flat.copy()
    ridge[95:105] = 80
    building[100:103] = 20
    clear, behind_ridge, behind_building = (
        formula.losses_along(radio(), direction)[-1]
        for direction in (northwards(5, flat), northwards(5, ridge), northwards(5, flat, building))
    )
    assert behind_ridge > clear + 8
    assert behind_building > clear + 8


def test_a_taller_antenna_reaches_better_over_hills():
    rng = np.random.default_rng(3)
    direction = northwards(10, np.cumsum(rng.normal(0, 3, 401)))
    low, high = (formula.losses_along(radio(antenna_m=height), direction)[20:] for height in (2, 40))
    assert np.median(low - high) > 2
    # Here and there the recommendation itself says otherwise, by little.
    assert (high <= low + 1).mean() > 0.98
