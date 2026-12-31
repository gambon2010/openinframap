"""Fork: the signal between two points: what of a radio is heard at the other end, straight
(the reflections are the reach's: reach.py)."""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

from .clutter import Progress
from .directions import FARTHEST_KM, NEAR_KM, RINGS, Surroundings, one_direction, places_at, way_between
from .formula import NEAREST_KM, clear_loss, losses_along
from .ground import box_around, read_grid
from .reach import Station
from ..terrain.sight import END_CLEAR

FEWEST_POINTS = 3  # the formula needs one between the ends


@dataclass(frozen=True)
class Link:
    signal_dbm: float
    # Above the weakest signal heard there; and what it would be with nothing in the way.
    margin_db: float
    clear_margin_db: float


class TooFar(Exception):
    """Further than a reach is ever computed."""


def link_to(
    station: Station, longitude: float, latitude: float, surroundings: Surroundings, progress: Progress
) -> Link | None:
    """None where the terrain is missing on the way."""
    radio = station.radio
    distance, bearing = way_between(radio.longitude, radio.latitude, longitude, latitude)
    kilometres = float(distance)
    if kilometres > FARTHEST_KM:
        raise TooFar
    clear = station.sent_dbm - float(clear_loss(radio.frequency_mhz, max(kilometres, NEAREST_KM)))
    loss = station.sent_dbm - clear
    if kilometres >= NEAREST_KM:
        found = loss_over(station, kilometres, float(bearing), surroundings, progress)
        if found is None:
            return None
        loss = found
    signal = station.sent_dbm - loss
    return Link(signal, signal - station.weakest_dbm, clear - station.weakest_dbm)


def loss_over(
    station: Station, kilometres: float, bearing: float, surroundings: Surroundings, progress: Progress
) -> float | None:
    """The formula's loss that far away that way."""
    radio = station.radio
    at = (radio.longitude, radio.latitude)
    ring = RINGS[0] if kilometres <= NEAR_KM else RINGS[-1]
    count = max(FEWEST_POINTS, math.ceil(kilometres / ring.step_km) + 1)
    distances = np.linspace(0, kilometres, count)
    places = places_at(at, distances[None, :], np.array([[bearing]]))
    grid = read_grid(box_around(*places, ring.zoom), surroundings.assumed, progress)
    way = one_direction(grid, at, distances, bearing, surroundings.bare_ground)
    if way.known_until(0) < count:
        return None
    metres = distances * 1000
    way.standing[0, (metres <= END_CLEAR) | (metres >= metres[-1] - END_CLEAR)] = 0.0
    return float(losses_along(radio, way.one(0), from_km=kilometres)[-1])
