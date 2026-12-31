"""Fork: the ground and what stands on it along directions all around a radio, sampled from
the grids (ground.py): every 25 m to 30 km, every 50 m on coarser terrain past that, where the grid
would take gigabytes otherwise and a point stands for more ground anyway."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import shapely

from ..terrain import obstacles
from ..terrain.sight import EARTH_RADIUS, END_CLEAR
from .clutter import Progress, part_of
from .formula import Direction
from .ground import Grid, box_around, read_grid

Degrees = float | np.ndarray

COUNT = 720  # directions: one every half degree
NEAR_KM = 30.0


@dataclass(frozen=True)
class Ring:
    """Part of the way out: up to where, read from the terrain's zoom, a point every..."""

    until_km: float
    zoom: int
    step_km: float


RINGS = (Ring(NEAR_KM, 13, 0.025), Ring(100.0, 11, 0.05))
FARTHEST_KM = RINGS[-1].until_km


@dataclass(frozen=True)
class Surroundings:
    """What's counted on the ground: the heights taken where the map gives none (None:
    neither trees nor buildings), and where the terrain is bare ground (elsewhere it holds
    them already)."""

    assumed: obstacles.Heights | None
    bare_ground: shapely.Geometry


@dataclass(frozen=True)
class Directions:
    """Per direction (rows, clockwise from the north) and distance (columns)."""

    distances: np.ndarray  # km, the same for every direction
    longitudes: np.ndarray
    latitudes: np.ndarray
    ground: np.ndarray  # NaN: no terrain there
    standing: np.ndarray

    @property
    def count(self) -> int:
        return len(self.ground)

    def one(self, index: int) -> Direction:
        """A direction as the formula takes it. Past the end of the terrain its ground is
        carried on (known_until says where that is)."""
        ground = self.ground[index].astype(np.float64)
        known = self.known_until(index)
        ground[known:] = ground[known - 1] if known else 0.0
        return Direction(
            self.distances,
            self.longitudes[index],
            self.latitudes[index],
            ground,
            ground + self.standing[index],
        )

    def known_until(self, index: int) -> int:
        """How many points, from the radio out, have terrain."""
        missing = np.flatnonzero(np.isnan(self.ground[index]))
        return int(missing[0]) if len(missing) else len(self.distances)


def read_directions(
    at: tuple[float, float], reach_km: float, surroundings: Surroundings, progress: Progress
) -> tuple[Directions, Grid]:
    """Around a place (longitude, latitude), as far as `reach_km`; and the grid of the first
    ring."""
    rings = [ring for i, ring in enumerate(RINGS) if i == 0 or RINGS[i - 1].until_km < reach_km]
    parts, grids = [], []
    for i, ring in enumerate(rings):
        distances = distances_of(rings, i, reach_km)
        box = box_around(*places_around(at, distances, COUNT), ring.zoom)
        grids.append(read_grid(box, surroundings.assumed, part_of(progress, i, len(rings))))
        parts.append(sampled(grids[-1], at, distances, COUNT, surroundings.bare_ground))
    whole = Directions(
        np.concatenate([part.distances for part in parts]),
        *(
            np.hstack([getattr(part, name) for part in parts])
            for name in ("longitudes", "latitudes", "ground", "standing")
        ),
    )
    whole.standing[:, whole.distances * 1000 <= END_CLEAR] = 0.0
    return whole, grids[0]


def sampled(
    grid: Grid, at: tuple[float, float], distances: np.ndarray, count: int, bare_ground: shapely.Geometry
) -> Directions:
    """The grid read along `count` directions around a place. What stands is only counted
    where the terrain is bare ground."""
    return read_at(grid, distances, *places_around(at, distances, count), bare_ground)


def one_direction(
    grid: Grid, at: tuple[float, float], distances: np.ndarray, bearing: float, bare_ground: shapely.Geometry
) -> Directions:
    """The same towards one bearing."""
    return read_at(grid, distances, *places_at(at, distances[None, :], np.array([[bearing]])), bare_ground)


def read_at(
    grid: Grid,
    distances: np.ndarray,
    longitudes: np.ndarray,
    latitudes: np.ndarray,
    bare_ground: shapely.Geometry,
) -> Directions:
    standing = grid.standing_at(longitudes, latitudes)
    if standing.any():
        standing = np.where(shapely.contains_xy(bare_ground, longitudes, latitudes), standing, 0.0)
    return Directions(distances, longitudes, latitudes, grid.ground_at(longitudes, latitudes), standing)


def distances_of(rings: list[Ring], index: int, reach_km: float) -> np.ndarray:
    """A ring's distances: from the radio itself for the first, after the one before else."""
    ring = rings[index]
    start = rings[index - 1].until_km + ring.step_km if index else 0.0
    end = min(ring.until_km, reach_km)
    return np.arange(start, end + ring.step_km / 2, ring.step_km)


def places_around(
    at: tuple[float, float], distances: np.ndarray, count: int
) -> tuple[np.ndarray, np.ndarray]:
    """The longitudes and latitudes at these distances (km) in `count` directions, clockwise
    from the north."""
    return places_at(at, distances[None, :], (np.arange(count) * 360 / count)[:, None])


def places_at(
    at: tuple[float, float], distances: np.ndarray, bearings_deg: np.ndarray
) -> tuple[np.ndarray, np.ndarray]:
    """The longitudes and latitudes at these distances (km) and bearings."""
    bearings = np.radians(bearings_deg)
    angle = distances * 1000 / EARTH_RADIUS
    longitude, latitude = np.radians(at)
    latitudes = np.arcsin(
        np.sin(latitude) * np.cos(angle) + np.cos(latitude) * np.sin(angle) * np.cos(bearings)
    )
    longitudes = longitude + np.arctan2(
        np.sin(bearings) * np.sin(angle) * np.cos(latitude),
        np.cos(angle) - np.sin(latitude) * np.sin(latitudes),
    )
    return np.degrees(longitudes), np.degrees(latitudes)


def way_between(
    longitude: Degrees, latitude: Degrees, to_longitude: Degrees, to_latitude: Degrees
) -> tuple[np.ndarray, np.ndarray]:
    """The distance (km) and the bearing (degrees clockwise from the north) from places to
    others."""
    away = np.radians(np.subtract(to_longitude, longitude))
    here, there = np.radians(latitude), np.radians(to_latitude)
    east = np.sin(away) * np.cos(there)
    north = np.cos(here) * np.sin(there) - np.sin(here) * np.cos(there) * np.cos(away)
    ahead = np.sin(here) * np.sin(there) + np.cos(here) * np.cos(there) * np.cos(away)
    distances = np.arctan2(np.hypot(east, north), ahead) * EARTH_RADIUS / 1000
    return distances, np.degrees(np.arctan2(east, north)) % 360
