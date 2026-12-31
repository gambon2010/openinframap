"""Fork: the radio losses along a direction (ITU-R P.1812, 30 MHz to 6 GHz): the native
library made by native/build.sh, called from here. Python lets go of its lock during a call:
directions computed in threads really run at the same time."""

from __future__ import annotations

import ctypes
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import numpy as np

LIBRARY = Path(__file__).parent / "native" / "libradio-losses.so"
LOWEST_MHZ, HIGHEST_MHZ = 30.0, 6000.0
# The formula starts at 250 m; nearer, the signal is strong whatever stands around.
NEAREST_KM = 0.25
# The loss over 1 km at 1 GHz with nothing in the way (dB).
FREE_SPACE_DB = 92.45
# The air over France: ITU's own maps of the two values can't be passed on with the
# software: these are middling ones for the region. 10 more or less on either moves the loss
# by 1.5 dB at most, and by 0.1 dB within 15 km (tried 2026-12-31).
REFRACTIVITY_LAPSE = 45.0
SEA_LEVEL_REFRACTIVITY = 325.0

Numbers = np.ndarray
_doubles = np.ctypeslib.ndpointer(dtype=np.float64, flags="C_CONTIGUOUS")


class NativeRadio(ctypes.Structure):
    """As losses.cpp declares it (Radio)."""

    _fields_ = [
        (name, ctypes.c_double)
        for name in (
            "latitude",
            "longitude",
            "frequency_ghz",
            "antenna_m",
            "listener_m",
            "refractivity_lapse",
            "sea_level_refractivity",
        )
    ]


@dataclass(frozen=True)
class Radio:
    """Where a radio stands and what it sends on; the heights are above the ground."""

    longitude: float
    latitude: float
    frequency_mhz: float
    antenna_m: float
    listener_m: float

    def native(self) -> NativeRadio:
        return NativeRadio(
            self.latitude,
            self.longitude,
            self.frequency_mhz / 1000,
            self.antenna_m,
            self.listener_m,
            REFRACTIVITY_LAPSE,
            SEA_LEVEL_REFRACTIVITY,
        )


@dataclass(frozen=True)
class Direction:
    """The points of a direction, the radio's own first: their distance from it (km), their
    place, the ground and the top of what stands on it (metres above the sea)."""

    distances: Numbers
    longitudes: Numbers
    latitudes: Numbers
    ground: Numbers
    tops: Numbers


@lru_cache(maxsize=1)
def library() -> ctypes.CDLL:
    loaded = ctypes.CDLL(str(LIBRARY))
    loaded.losses_along.argtypes = (ctypes.POINTER(NativeRadio), ctypes.c_int, ctypes.c_int, *[_doubles] * 6)
    loaded.losses_along.restype = None
    return loaded


def losses_along(radio: Radio, direction: Direction, from_km: float = NEAREST_KM) -> Numbers:
    """The loss (dB) from the radio to each point, between antennas without gain; NaN nearer
    than `from_km`, which can't be nearer than the formula goes."""
    losses = np.full(len(direction.distances), np.nan)
    first = int(np.searchsorted(direction.distances, max(from_km, NEAREST_KM)))
    library().losses_along(
        ctypes.byref(radio.native()),
        len(losses),
        max(first, 2),  # a path needs a point between its ends
        *(np.ascontiguousarray(column, dtype=np.float64) for column in columns(direction)),
        losses,
    )
    return losses


def clear_loss(frequency_mhz: float, kilometres: Numbers | float) -> Numbers | float:
    """The loss (dB) with nothing in the way."""
    return FREE_SPACE_DB + 20 * np.log10(frequency_mhz / 1000) + 20 * np.log10(kilometres)


def columns(direction: Direction) -> tuple[Numbers, ...]:
    """In the order losses.cpp takes them."""
    return (
        direction.distances,
        direction.latitudes,
        direction.longitudes,
        direction.ground,
        direction.tops,
    )
