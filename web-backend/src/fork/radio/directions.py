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
from .ground import box_around, read_grid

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
) -> Directions:
    """Around a place (longitude, latitude), as far as `reach_km`."""
    rings = [ring for i, ring in enumerate(RINGS) if i == 0 or RINGS[i - 1].until_km < reach_km]
    per_ring = [distances_of(rings, i, reach_km) for i in range(len(rings))]
    parts = []
    for i, (ring, distances) in enumerate(zip(rings, per_ring)):
        longitudes, latitudes = places_around(at, distances)
        grid = read_grid(
            box_around(longitudes, latitudes, ring.zoom),
            surroundings.assumed,
            part_of(progress, i, len(rings)),
        )
        standing = grid.standing_at(longitudes, latitudes)
        parts.append((longitudes, latitudes, grid.ground_at(longitudes, latitudes), standing))
    distances = np.concatenate(per_ring)
    longitudes, latitudes, ground, standing = (np.hstack(columns) for columns in zip(*parts))
    if surroundings.assumed is not None:
        standing = np.where(
            shapely.contains_xy(surroundings.bare_ground, longitudes, latitudes), standing, 0.0
        )
        standing[:, distances * 1000 <= END_CLEAR] = 0.0
    return Directions(distances, longitudes, latitudes, ground, standing)


def distances_of(rings: list[Ring], index: int, reach_km: float) -> np.ndarray:
    """A ring's distances: from the radio itself for the first, after the one before else."""
    ring = rings[index]
    start = rings[index - 1].until_km + ring.step_km if index else 0.0
    end = min(ring.until_km, reach_km)
    return np.arange(start, end + ring.step_km / 2, ring.step_km)


def places_around(at: tuple[float, float], distances: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """The longitudes and latitudes at these distances (km) in every direction."""
    bearings = np.radians(np.arange(COUNT) * 360 / COUNT)[:, None]
    angle = (distances * 1000 / EARTH_RADIUS)[None, :]
    longitude, latitude = np.radians(at)
    latitudes = np.arcsin(
        np.sin(latitude) * np.cos(angle) + np.cos(latitude) * np.sin(angle) * np.cos(bearings)
    )
    longitudes = longitude + np.arctan2(
        np.sin(bearings) * np.sin(angle) * np.cos(latitude),
        np.cos(angle) - np.sin(latitude) * np.sin(latitudes),
    )
    return np.degrees(longitudes), np.degrees(latitudes)
