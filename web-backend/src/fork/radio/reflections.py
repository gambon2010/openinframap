"""Fork: the signal sent on by the walls of tall buildings (walls.py): a radio out of sight
may be heard by way of a cathedral. Each group of walls the radio lights up is taken as a
second, much weaker radio, whose own way to the listener follows the same formula.

A rough wall scatters part of what reaches it, the most straight ahead (Lambert's law; the
"effective roughness" model, Degli-Esposti and others, 2007). One bounce only, and not the
mirror-like flash of a smooth wall, stronger but only felt along a narrow strip."""

from __future__ import annotations

import math
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, replace

import numpy as np
import shapely

from ..terrain.sight import END_CLEAR
from .clutter import Progress
from .directions import Directions, places_at, sampled, way_between
from .formula import NEAREST_KM, Direction, Radio, clear_loss, losses_along
from .ground import Grid
from .walls import Walls, walls_in

# The share of the arriving wave's strength a wall scatters: half of it bounces off
# concrete, and four tenths of that goes in every direction (published values: 0.2 to 0.4).
# Checked against Sionna RT, a ray tracer: to 0.1 dB on a metal wall, where nothing is absorbed.
SCATTERED = 0.5 * 0.4
LIGHT_KM_PER_S = 299_792.458
# Walls whose way from the radio is worked out, the largest and nearest; then those kept.
TRIED, KEPT = 1000, 200
COUNT = 180  # directions around each
STEP_KM = 0.05
WAY_STEP_KM = 0.02  # along the way from the radio to the walls
NEAREST_WALL_KM = 0.01
FARTHEST_KM = 8.0
# Around a wall's middle, its own building doesn't hide it.
OWN_BUILDING_KM = 0.06


@dataclass(frozen=True)
class Reflection:
    """The margins (dB) around a group of walls, as a Reach has them around the radio."""

    longitude: float
    latitude: float
    height: float
    distances: np.ndarray
    margins: np.ndarray


@dataclass(frozen=True)
class Sender:
    """What the walls receive from: the radio, its strength sent, the weakest heard."""

    radio: Radio
    sent_dbm: float
    weakest_dbm: float


def reflections_of(
    sender: Sender, grid: Grid, bare_ground: shapely.Geometry, threads: ThreadPoolExecutor, progress: Progress
) -> list[Reflection]:
    walls = walls_in(grid)
    lit = strongest(walls, lit_area_per_km2(walls, sender.radio), TRIED)
    received = np.array(
        list(threads.map(lambda i: received_dbm(sender, lit, i, grid, bare_ground), range(len(lit.heights))))
    )
    sent_on = received + gain_db(lit_areas(lit, sender.radio), sender.radio.frequency_mhz)
    order = np.argsort(-sent_on)[:KEPT]
    found = []
    for done, reflection in enumerate(
        threads.map(lambda i: around(sender, lit, int(i), float(received[i]), grid, bare_ground), order), 1
    ):
        progress(done / len(order))
        if reflection is not None:
            found.append(reflection)
    return found


def strongest(walls: Walls, score: np.ndarray, count: int) -> Walls:
    return walls.only(np.argsort(-score)[:count])


def lit_areas(walls: Walls, radio: Radio) -> np.ndarray:
    """The walls' areas as seen from the radio (m²)."""
    _, bearings = way_between(walls.longitudes, walls.latitudes, radio.longitude, radio.latitude)
    return (walls.areas * walls.facing(bearings)).sum(axis=1)


def lit_area_per_km2(walls: Walls, radio: Radio) -> np.ndarray:
    distances, _ = way_between(walls.longitudes, walls.latitudes, radio.longitude, radio.latitude)
    return lit_areas(walls, radio) / np.maximum(distances, NEAREST_KM) ** 2


def gain_db(seen_m2: np.ndarray, frequency_mhz: float) -> np.ndarray:
    """What a scattering wall sends on, against what an antenna without gain receives there.
    `seen_m2`: its area as seen from both sides."""
    wavelength_m = LIGHT_KM_PER_S / frequency_mhz / 1000
    with np.errstate(divide="ignore"):
        return 10 * np.log10(16 * math.pi * SCATTERED**2 * seen_m2 / wavelength_m**2)


def received_dbm(
    sender: Sender, walls: Walls, index: int, grid: Grid, bare_ground: shapely.Geometry
) -> float:
    """What an antenna without gain would receive at a group of walls."""
    radio, height = sender.radio, max(1.0, float(walls.heights[index]))
    distance, bearing = way_between(
        radio.longitude, radio.latitude, walls.longitudes[index], walls.latitudes[index]
    )
    kilometres = max(float(distance), NEAREST_WALL_KM)
    distances = np.linspace(0, kilometres, max(3, math.ceil(kilometres / WAY_STEP_KM) + 1))
    way = one_way(grid, (radio.longitude, radio.latitude), distances, float(bearing), bare_ground)
    way.standing[0, distances >= kilometres - OWN_BUILDING_KM] = 0
    way.standing[0, distances * 1000 <= END_CLEAR] = 0
    if way.known_until(0) < len(distances):
        return -math.inf
    if kilometres < NEAREST_KM:
        # Too near for the formula: all of it if in sight, else nothing.
        if not in_sight(way.one(0), radio.antenna_m, height):
            return -math.inf
        return sender.sent_dbm - float(clear_loss(radio.frequency_mhz, kilometres))
    there = replace(radio, listener_m=height)
    return sender.sent_dbm - float(losses_along(there, way.one(0), from_km=kilometres)[-1])


def in_sight(way: Direction, antenna_m: float, height: float) -> bool:
    """Whether a straight line goes from one end to the other over everything between."""
    line = np.linspace(way.ground[0] + antenna_m, way.ground[-1] + height, len(way.ground))
    return bool((way.tops[1:-1] <= line[1:-1]).all())


def one_way(
    grid: Grid, at: tuple[float, float], distances: np.ndarray, bearing: float, bare_ground: shapely.Geometry
) -> Directions:
    longitudes, latitudes = places_at(at, distances[None, :], np.array([[bearing]]))
    standing = np.where(
        shapely.contains_xy(bare_ground, longitudes, latitudes), grid.standing_at(longitudes, latitudes), 0.0
    )
    return Directions(distances, longitudes, latitudes, grid.ground_at(longitudes, latitudes), standing)


def around(
    sender: Sender, walls: Walls, index: int, received: float, grid: Grid, bare_ground: shapely.Geometry
) -> Reflection | None:
    """The margins around a group of walls; None if they send on too little to be heard."""
    radio, at = sender.radio, (float(walls.longitudes[index]), float(walls.latitudes[index]))
    _, to_radio = way_between(
        walls.longitudes[index], walls.latitudes[index], radio.longitude, radio.latitude
    )
    bearings = np.arange(COUNT) * 360 / COUNT
    seen = (walls.areas[index] * walls.facing(np.array(to_radio)) * walls.facing(bearings)).sum(axis=1)
    sent = received + gain_db(seen, radio.frequency_mhz)
    spare = sent.max() - sender.weakest_dbm - float(clear_loss(radio.frequency_mhz, 1.0))
    farthest = min(FARTHEST_KM, 10 ** (spare / 20)) if math.isfinite(spare) else 0.0
    if farthest < NEAREST_KM:
        return None
    distances = np.arange(0, farthest + STEP_KM, STEP_KM)
    directions = sampled(grid, at, distances, COUNT, bare_ground)
    directions.standing[:, distances <= OWN_BUILDING_KM] = 0
    second = Radio(*at, radio.frequency_mhz, max(1.0, float(walls.heights[index])), radio.listener_m)
    margins = np.full(directions.ground.shape, -np.inf, dtype=np.float32)
    for way in np.flatnonzero(np.isfinite(sent)):
        margins[way] = margins_from(second, directions, int(way), sent[way] - sender.weakest_dbm)
    return Reflection(*at, float(walls.heights[index]), distances, margins)


def margins_from(radio: Radio, directions: Directions, way: int, above_weakest: float) -> np.ndarray:
    margins = above_weakest - losses_along(radio, directions.one(way))
    first = int(np.argmax(~np.isnan(margins)))
    margins[:first] = margins[first]
    margins[directions.known_until(way) :] = -np.inf
    return np.where(np.isnan(margins), -np.inf, margins)
