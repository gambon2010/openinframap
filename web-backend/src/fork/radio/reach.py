"""Fork: where a radio is heard: how far the signal is above the weakest the other end hears
(its margin, dB), in every direction (directions.py) by the formula (formula.py)."""

from __future__ import annotations

import math
import os
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field, replace

import numpy as np

from .clutter import Progress, part_of
from .directions import COUNT, FARTHEST_KM, Directions, Surroundings, read_directions
from .formula import Radio, clear_loss, losses_along
from .ground import Grid
from .reflections import Reflection, Sender, reflections_of

# Tried one after the other, the next only if the radio is still heard near the end of
# this one: a walkie-talkie doesn't wait for 100 km of trees and houses.
STAGES_KM = (10.0, 30.0, FARTHEST_KM)
# "Near the end": the last fifth of a stage.
LAST_PART = 0.8
THREADS = max(1, (os.cpu_count() or 2) - 2)


@dataclass(frozen=True)
class Station:
    """A radio, what it sends with, and the weakest signal heard at the other end."""

    radio: Radio
    power_w: float
    gain_dbi: float
    weakest_dbm: float

    @property
    def sent_dbm(self) -> float:
        return 10 * math.log10(self.power_w * 1000) + self.gain_dbi

    @property
    def farthest_km(self) -> float:
        """Where it would no longer be heard with nothing at all in the way."""
        spare = self.sent_dbm - self.weakest_dbm - float(clear_loss(self.radio.frequency_mhz, 1.0))
        return min(10 ** (spare / 20), FARTHEST_KM)


@dataclass(frozen=True)
class Reach:
    """The margins per direction (rows, clockwise from the north) and distance (columns);
    NaN where nothing can be said (no terrain)."""

    station: Station
    distances: np.ndarray  # km
    margins: np.ndarray
    reflections: list[Reflection] = field(default_factory=list)

    @property
    def cut_short(self) -> bool:
        """Still heard where the terrain files end: it may be heard further."""
        end = np.argmax(np.isnan(self.margins), axis=1)
        ends = np.flatnonzero(end > 0)
        return bool((self.margins[ends, end[ends] - 1] >= 0).any())


def reach_of(station: Station, surroundings: Surroundings, reflected: bool, progress: Progress) -> Reach:
    """`reflected`: with what tall buildings send on."""
    limit = station.farthest_km
    stages = [stage for stage in STAGES_KM if stage < limit] + [limit]
    direct = part_of(progress, 0, 2) if reflected else progress
    for number, stage in enumerate(stages):
        found, grid = reach_within(station, stage, surroundings, part_of(direct, number, len(stages)))
        if not heard_near_the_end(found):
            break
    if not reflected:
        return found
    sender = Sender(station.radio, station.sent_dbm, station.weakest_dbm)
    with ThreadPoolExecutor(THREADS) as threads:
        sent_on = reflections_of(sender, grid, surroundings.bare_ground, threads, part_of(progress, 1, 2))
    return replace(found, reflections=sent_on)


def reach_within(
    station: Station, reach_km: float, surroundings: Surroundings, progress: Progress
) -> tuple[Reach, Grid]:
    at = (station.radio.longitude, station.radio.latitude)
    directions, grid = read_directions(at, reach_km, surroundings, part_of(progress, 0, 2))
    margins = np.empty((COUNT, len(directions.distances)), dtype=np.float32)
    computing = part_of(progress, 1, 2)
    with ThreadPoolExecutor(THREADS) as threads:
        rows = threads.map(lambda index: margins_along(station, directions, index), range(COUNT))
        for index, row in enumerate(rows):
            margins[index] = row
            computing((index + 1) / COUNT)
    return Reach(station, directions.distances, margins), grid


def margins_along(station: Station, directions: Directions, index: int) -> np.ndarray:
    losses = losses_along(station.radio, directions.one(index))
    margins = station.sent_dbm - losses - station.weakest_dbm
    margins[directions.known_until(index) :] = np.nan
    # Nearer than the formula goes, the signal of its first distance: stronger, if anything.
    first = int(np.argmax(~np.isnan(losses)))
    margins[:first] = margins[first]
    return margins


def heard_near_the_end(reach: Reach) -> bool:
    last_part = reach.distances >= reach.distances[-1] * LAST_PART
    return bool((reach.margins[:, last_part] >= 0).any())
