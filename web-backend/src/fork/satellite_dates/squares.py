"""Fork: the squares satellite images are kept by, the web map's tiles at zoom 12 (6.5 km
wide in France), and an area: the squares chosen together, a block of up to 4 by 4. Pure."""

from __future__ import annotations

import math
import re
from collections.abc import Iterator
from dataclasses import dataclass

ZOOM = 12
SQUARES_ACROSS = 2**ZOOM
MOST_ACROSS = 4
# Sentinel-2's 10 m kept whole in France (6.5 km over 1024 pixels), a little less at the equator.
SQUARE_PIXELS = 1024
WORLD_HALF = 20037508.342789244  # Web Mercator's metres from the middle to an edge
SQUARE_METRES = 2 * WORLD_HALF / SQUARES_ACROSS

Bounds = tuple[float, float, float, float]  # west, south, east, north
Square = tuple[int, int]

AREA_NAME = re.compile(r"(\d{1,4})-(\d{1,4})-([1-9])")


@dataclass(frozen=True)
class Area:
    """A block of squares: its north-west one, and how many across (as many down)."""

    x: int
    y: int
    across: int

    def __post_init__(self) -> None:
        last = SQUARES_ACROSS - self.across
        if not (1 <= self.across <= MOST_ACROSS and 0 <= self.x <= last and 0 <= self.y <= last):
            raise ValueError(f"Not an area of the map: {self}")

    @classmethod
    def named(cls, name: str) -> Area:
        """From its name; ValueError if it isn't one."""
        match = AREA_NAME.fullmatch(name)
        if not match:
            raise ValueError(f"An area is x-y-across: {name!r}")
        return cls(*(int(part) for part in match.groups()))

    @property
    def name(self) -> str:
        return f"{self.x}-{self.y}-{self.across}"

    def squares(self) -> Iterator[Square]:
        for y in range(self.y, self.y + self.across):
            for x in range(self.x, self.x + self.across):
                yield x, y

    @property
    def mercator(self) -> Bounds:
        """In Web Mercator's metres."""
        west = self.x * SQUARE_METRES - WORLD_HALF
        north = WORLD_HALF - self.y * SQUARE_METRES
        size = self.across * SQUARE_METRES
        return west, north - size, west + size, north

    @property
    def degrees(self) -> Bounds:
        west, south, east, north = self.mercator
        return longitude(west), latitude(south), longitude(east), latitude(north)


def longitude(metres: float) -> float:
    return metres / WORLD_HALF * 180


def latitude(metres: float) -> float:
    return math.degrees(math.atan(math.sinh(metres / WORLD_HALF * math.pi)))
