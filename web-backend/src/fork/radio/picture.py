"""Fork: a radio's reach as a picture to lay on the map: three steps, not a smooth scale (the
formula is several decibels out: finer colours would claim more than it knows)."""

from __future__ import annotations

import io
import zlib
from dataclasses import dataclass

import numpy as np
from PIL import Image

from ..terrain.sight import EARTH_RADIUS
from .directions import way_between
from .reach import Reach

# A pixel covers this much ground, unless the picture would be too large or tiny (pixels
# across): streets show, and a reach of 100 km still takes seconds.
PIXEL_KM = 0.03
FEWEST_PIXELS, MOST_PIXELS = 1000, 3600
NOT_HEARD = 0
SILENT_DB = -200.0  # a margin as good as none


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


def step_at(margin_db: float) -> str | None:
    """The step a margin falls in; None: not heard."""
    reached = [step.name for step in STEPS if margin_db >= step.from_db]
    return reached[-1] if reached else None


# Heard only by way of a tall building: hatched, in the weakest step's colour.
REFLECTED = "reflected"
REFLECTED_PLACE = len(STEPS) + 1
HATCH_PIXELS = 8


@dataclass(frozen=True)
class Picture:
    png: bytes
    pixels: int  # across, and down
    # Its corners on the map: west, south, east, north.
    bounds: tuple[float, float, float, float]
    km2: dict[str, float]  # the ground covered, per step, and by reflection only
    # Per pixel heard only by reflection: which of `walls` sends the most there, its place in
    # the list plus one (0 elsewhere). Packed: 2 MB a picture otherwise.
    packed_sources: bytes
    walls: list[tuple[float, float]]  # longitude, latitude

    def wall_heard_at(self, longitude: float, latitude: float) -> tuple[float, float] | None:
        """Where what's heard there comes from, if only by reflection."""
        longitudes, latitudes = pixel_places(self.bounds, self.pixels)
        column = int(np.abs(longitudes - longitude).argmin())
        row = int(np.abs(latitudes - latitude).argmin())
        west, south, east, north = self.bounds
        if not (west <= longitude <= east and south <= latitude <= north):
            return None
        sources = np.frombuffer(zlib.decompress(self.packed_sources), dtype=np.uint8)
        source = int(sources[row * self.pixels + column])
        return self.walls[source - 1] if source else None


def picture_of(reach: Reach) -> Picture:
    """In web Mercator, as the map draws it: no wider than what's heard."""
    radio = reach.station.radio
    heard = heard_km(reach)
    pixels = int(np.clip(2 * heard / PIXEL_KM, FEWEST_PIXELS, MOST_PIXELS))
    bounds = bounds_around(radio.longitude, radio.latitude, heard)
    longitudes, latitudes = pixel_places(bounds, pixels)
    distances, bearings = way_between(
        radio.longitude, radio.latitude, longitudes[None, :], latitudes[:, None]
    )
    direct = margins_at(reach.distances, reach.margins, distances, bearings)
    whole, sources = with_reflections(direct, reach, longitudes, latitudes)
    steps = steps_of(whole)
    by_reflection = (steps != NOT_HEARD) & ~(direct >= 0)
    steps[by_reflection] = REFLECTED_PLACE
    sources[~by_reflection] = 0
    return Picture(
        png_of(steps),
        pixels,
        bounds,
        areas(steps, bounds, latitudes),
        zlib.compress(sources.tobytes(), level=1),
        [(each.longitude, each.latitude) for each in reach.reflections],
    )


def with_reflections(
    direct: np.ndarray, reach: Reach, longitudes: np.ndarray, latitudes: np.ndarray
) -> tuple[np.ndarray, np.ndarray]:
    """The margins with what the tall buildings send on (the powers add up), and which of
    them sends the most to each pixel (its place in the list plus one)."""
    power, strongest = as_power(direct), np.zeros(direct.shape)
    sources = np.zeros(direct.shape, dtype=np.uint8)
    for number, reflection in enumerate(reach.reflections, 1):
        west, south, east, north = bounds_around(
            reflection.longitude, reflection.latitude, reflection.distances[-1]
        )
        columns = slice(*np.searchsorted(longitudes, (west, east)))
        rows = slice(*np.searchsorted(-latitudes, (-north, -south)))
        distances, bearings = way_between(
            reflection.longitude, reflection.latitude, longitudes[None, columns], latitudes[rows, None]
        )
        margins = margins_at(reflection.distances, reflection.margins, distances, bearings)
        sent = as_power(margins)
        power[rows, columns] += sent
        stronger = sent > strongest[rows, columns]
        strongest[rows, columns] = np.where(stronger, sent, strongest[rows, columns])
        sources[rows, columns] = np.where(stronger, number, sources[rows, columns])
    with np.errstate(divide="ignore"):
        return 10 * np.log10(power), sources


def as_power(margins: np.ndarray) -> np.ndarray:
    """Out of decibels; nothing where nothing is known."""
    return np.where(np.isnan(margins), 0.0, 10 ** (margins / 10))


def heard_km(reach: Reach) -> float:
    """As far as it's heard anywhere, and a little more."""
    radio = reach.station.radio
    heard = np.flatnonzero((reach.margins >= 0).any(axis=0))
    farthest = float(reach.distances[heard[-1]]) if len(heard) else float(reach.distances[1])
    for reflection in reach.reflections:
        there, _ = way_between(radio.longitude, radio.latitude, reflection.longitude, reflection.latitude)
        beyond = np.flatnonzero((reflection.margins >= 0).any(axis=0))
        if len(beyond):
            farthest = max(farthest, float(there) + float(reflection.distances[beyond[-1]]))
    return farthest * 1.02


def bounds_around(longitude: float, latitude: float, km: float) -> tuple[float, float, float, float]:
    up = np.degrees(km * 1000 / EARTH_RADIUS)
    # At the edge farthest from the equator, where a degree is the narrowest.
    across = up / np.cos(np.radians(abs(latitude) + up))
    return (longitude - across, latitude - up, longitude + across, latitude + up)


def pixel_places(bounds: tuple[float, float, float, float], pixels: int) -> tuple[np.ndarray, np.ndarray]:
    """Each column's longitude, each row's latitude (evenly spaced on the map, not in
    degrees)."""
    west, south, east, north = bounds
    middles = (np.arange(pixels) + 0.5) / pixels
    low, high = (np.arcsinh(np.tan(np.radians(latitude))) for latitude in (south, north))
    return west + (east - west) * middles, np.degrees(np.arctan(np.sinh(high + (low - high) * middles)))


def margins_at(
    computed: np.ndarray, margins: np.ndarray, distances: np.ndarray, bearings: np.ndarray
) -> np.ndarray:
    """The margins there, from those of each direction (rows) at each computed distance
    (columns): between the two directions on either side, at the nearest distance. NaN past
    the last."""
    count = len(margins)
    column = np.minimum(np.searchsorted(midpoints(computed), distances), len(computed) - 1)
    turn = bearings * count / 360
    before = np.floor(turn).astype(int)
    share = turn - before
    # A direction where nothing is sent on (-inf) counts for nothing, but only for itself.
    left = np.maximum(margins[before % count, column], SILENT_DB)
    right = np.maximum(margins[(before + 1) % count, column], SILENT_DB)
    found = left * (1 - share) + right * share
    return np.where(distances <= computed[-1], found, np.nan)


def midpoints(distances: np.ndarray) -> np.ndarray:
    return (distances[1:] + distances[:-1]) / 2


def steps_of(margins: np.ndarray) -> np.ndarray:
    known = np.nan_to_num(margins, nan=-np.inf)
    return np.digitize(known, [step.from_db for step in STEPS]).astype(np.uint8)


def png_of(steps: np.ndarray) -> bytes:
    rows, columns = np.indices(steps.shape)
    hatched = (rows + columns) % HATCH_PIXELS < HATCH_PIXELS / 2
    drawn = np.where(steps == REFLECTED_PLACE, np.where(hatched, 1, NOT_HEARD), steps)
    image = Image.fromarray(drawn.astype(np.uint8))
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
    at_equator = np.radians(east - west) * EARTH_RADIUS / 1000 / len(latitudes)
    per_row = (at_equator * np.cos(np.radians(latitudes))) ** 2
    names = [step.name for step in STEPS] + [REFLECTED]
    return {
        name: round(float(((steps == place).sum(axis=1) * per_row).sum()), 1)
        for place, name in enumerate(names, 1)
    }
