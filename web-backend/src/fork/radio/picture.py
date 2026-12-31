"""Fork: a radio's reach as a picture to lay on the map: three steps, not a smooth scale (the
formula is several decibels out: finer colours would claim more than it knows)."""

from __future__ import annotations

import io
from dataclasses import dataclass

import numpy as np
from PIL import Image

from ..terrain.sight import EARTH_RADIUS
from .directions import COUNT
from .reach import Reach

PIXELS = 1400  # across
NOT_HEARD = 0


@dataclass(frozen=True)
class Step:
    """A strength of signal: from how much margin (dB), its colour."""

    name: str
    from_db: float
    colour: tuple[int, int, int]


# The weakest first: a pixel holds its step's place in this list, plus one. 10 dB is how
# much a real signal may differ from the formula's.
STEPS = (
    Step("limit", 0, (186, 158, 224)),
    Step("usable", 10, (126, 87, 194)),
    Step("strong", 25, (74, 20, 140)),
)


@dataclass(frozen=True)
class Picture:
    png: bytes
    # Its corners on the map: west, south, east, north.
    bounds: tuple[float, float, float, float]
    km2: dict[str, float]  # the ground covered, per step


def picture_of(reach: Reach) -> Picture:
    """In web Mercator, as the map draws it: no wider than what's heard."""
    radio = reach.station.radio
    bounds = bounds_around(radio.longitude, radio.latitude, heard_km(reach))
    longitudes, latitudes = pixel_places(bounds)
    distances, bearings = from_radio(radio.longitude, radio.latitude, longitudes, latitudes)
    steps = steps_of(margins_at(reach, distances, bearings))
    return Picture(png_of(steps), bounds, areas(steps, bounds, latitudes))


def heard_km(reach: Reach) -> float:
    """As far as it's heard anywhere, and a little more."""
    heard = np.flatnonzero((reach.margins >= 0).any(axis=0))
    farthest = reach.distances[heard[-1]] if len(heard) else reach.distances[1]
    return float(farthest) * 1.02


def bounds_around(longitude: float, latitude: float, km: float) -> tuple[float, float, float, float]:
    up = np.degrees(km * 1000 / EARTH_RADIUS)
    # At the edge farthest from the equator, where a degree is the narrowest.
    across = up / np.cos(np.radians(abs(latitude) + up))
    return (longitude - across, latitude - up, longitude + across, latitude + up)


def pixel_places(bounds: tuple[float, float, float, float]) -> tuple[np.ndarray, np.ndarray]:
    """Each column's longitude, each row's latitude (evenly spaced on the map, not in
    degrees)."""
    west, south, east, north = bounds
    middles = (np.arange(PIXELS) + 0.5) / PIXELS
    low, high = (np.arcsinh(np.tan(np.radians(latitude))) for latitude in (south, north))
    return west + (east - west) * middles, np.degrees(np.arctan(np.sinh(high + (low - high) * middles)))


def from_radio(
    longitude: float, latitude: float, longitudes: np.ndarray, latitudes: np.ndarray
) -> tuple[np.ndarray, np.ndarray]:
    """Every pixel's distance (km) and bearing (degrees clockwise from the north)."""
    away = np.radians(longitudes - longitude)[None, :]
    there = np.radians(latitudes)[:, None]
    here = np.radians(latitude)
    east = np.sin(away) * np.cos(there)
    north = np.cos(here) * np.sin(there) - np.sin(here) * np.cos(there) * np.cos(away)
    ahead = np.sin(here) * np.sin(there) + np.cos(here) * np.cos(there) * np.cos(away)
    distances = np.arctan2(np.hypot(east, north), ahead) * EARTH_RADIUS / 1000
    return distances, np.degrees(np.arctan2(east, north)) % 360


def margins_at(reach: Reach, distances: np.ndarray, bearings: np.ndarray) -> np.ndarray:
    """The margins there: between the two directions on either side, at the nearest
    distance computed. NaN past the last."""
    nearest = np.searchsorted(midpoints(reach.distances), distances)
    column = np.minimum(nearest, len(reach.distances) - 1)
    turn = bearings * COUNT / 360
    before = np.floor(turn).astype(int)
    share = turn - before
    left = reach.margins[before % COUNT, column]
    right = reach.margins[(before + 1) % COUNT, column]
    margins = left * (1 - share) + right * share
    return np.where(distances <= reach.distances[-1], margins, np.nan)


def midpoints(distances: np.ndarray) -> np.ndarray:
    return (distances[1:] + distances[:-1]) / 2


def steps_of(margins: np.ndarray) -> np.ndarray:
    known = np.nan_to_num(margins, nan=-np.inf)
    return np.digitize(known, [step.from_db for step in STEPS]).astype(np.uint8)


def png_of(steps: np.ndarray) -> bytes:
    image = Image.fromarray(steps, mode="P")
    colours = [(0, 0, 0), *(step.colour for step in STEPS)]
    image.putpalette([value for colour in colours for value in colour])
    out = io.BytesIO()
    image.save(out, "PNG", transparency=NOT_HEARD, optimize=True)
    return out.getvalue()


def areas(
    steps: np.ndarray, bounds: tuple[float, float, float, float], latitudes: np.ndarray
) -> dict[str, float]:
    """Each step's ground (km²): a Mercator pixel is smaller away from the equator."""
    west, _, east, _ = bounds
    at_equator = np.radians(east - west) * EARTH_RADIUS / 1000 / PIXELS
    per_row = (at_equator * np.cos(np.radians(latitudes))) ** 2
    return {
        step.name: round(float(((steps == place).sum(axis=1) * per_row).sum()), 1)
        for place, step in enumerate(STEPS, 1)
    }
