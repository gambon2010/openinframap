"""Fork: places on the map as numbers that sort by place. A place's code interleaves the
bits of its position across and down the world (its quadkey at zoom 26, under a metre):
all of a tile's places follow each other, whatever its zoom, and so do all of a square's
inside it. Pure."""

import numpy as np
from numpy.typing import NDArray

# How fine a code is: a square of 0.6 m.
CODE_ZOOM = 26
EARTH_RADIUS_KM = 6371.0

Floats = NDArray[np.float64]
Codes = NDArray[np.int64]

# Spreading a number's bits one place apart (and back), a step at a time: how far, and
# the bits kept.
SPREAD = [
    (16, 0x0000FFFF0000FFFF),
    (8, 0x00FF00FF00FF00FF),
    (4, 0x0F0F0F0F0F0F0F0F),
    (2, 0x3333333333333333),
    (1, 0x5555555555555555),
]


def spread(numbers: Codes) -> Codes:
    for shift, kept in SPREAD:
        numbers = (numbers | (numbers << shift)) & kept
    return numbers


def gather(numbers: Codes) -> Codes:
    numbers = numbers & SPREAD[-1][1]
    wider = [kept for _, kept in SPREAD[-2::-1]] + [0x00000000FFFFFFFF]
    for (shift, _), kept in zip(SPREAD[::-1], wider):
        numbers = (numbers | (numbers >> shift)) & kept
    return numbers


def place_codes(lon: Floats, lat: Floats) -> Codes:
    """Each place's code."""
    side = 2**CODE_ZOOM
    across = (lon + 180) / 360 * side
    down = (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * side
    x, y = (np.clip(at, 0, side - 1).astype(np.int64) for at in (across, down))
    return spread(x) | (spread(y) << 1)


def positions(codes: Codes) -> tuple[Codes, Codes]:
    """The squares across and down the world (at CODE_ZOOM) the codes are."""
    return gather(codes), gather(codes >> 1)


def degrees(codes: Codes) -> tuple[Floats, Floats]:
    """The codes' longitudes and latitudes (their squares' middles)."""
    side = 2**CODE_ZOOM
    x, y = positions(codes)
    lon = (x + 0.5) / side * 360 - 180
    lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (y + 0.5) / side))))
    return lon, lat


def tile_codes(z: int, x: int, y: int) -> tuple[int, int]:
    """The first code of a tile and the first after it."""
    corner = np.array([x], dtype=np.int64), np.array([y], dtype=np.int64)
    tile = int((spread(corner[0]) | (spread(corner[1]) << 1))[0])
    shift = 2 * (CODE_ZOOM - z)
    return tile << shift, (tile + 1) << shift


def kilometres(lon: Floats, lat: Floats, from_lon: float, from_lat: float) -> Floats:
    """How far places are from one, in a straight line on the Earth."""
    lon1, lat1 = np.radians(from_lon), np.radians(from_lat)
    lon2, lat2 = np.radians(lon), np.radians(lat)
    half = np.sin((lat2 - lat1) / 2) ** 2 + np.cos(lat1) * np.cos(lat2) * np.sin((lon2 - lon1) / 2) ** 2
    return 2 * EARTH_RADIUS_KM * np.arcsin(np.sqrt(half))
