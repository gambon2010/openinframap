"""Fork: the walls of tall buildings that may send a radio's signal on, from the grid of what
stands (ground.py): a wall is where a tall pixel rises above the next one, so only what shows
over the roofs around counts. Walls within about 100 m of each other, at about the same height,
are taken together: a tower's top is seen from far beyond what its foot is."""

from __future__ import annotations

from dataclasses import dataclass
from itertools import pairwise

import numpy as np

from ..terrain.elevations import ground_metres_per_pixel
from .ground import Grid, places_of_pixels

# Lower ones hardly show over the houses around.
TALL_M = 20.0
SHOWING_M = 5.0
CELL_PIXELS = 8
# Metres above the ground: walls are cut at these heights.
CUTS_M = (0.0, 12.0, 20.0, 30.0, 45.0, 65.0, 90.0, 120.0, 1000.0)
# The four ways a wall faces: the neighbour's row and column, and its compass bearing.
FACING = ((-1, 0, 0.0), (0, 1, 90.0), (1, 0, 180.0), (0, -1, 270.0))
FACING_BEARINGS = np.array([bearing for _, _, bearing in FACING])


@dataclass(frozen=True)
class Walls:
    """Groups of walls (one per row)."""

    longitudes: np.ndarray
    latitudes: np.ndarray
    heights: np.ndarray  # of their middles, metres above the ground
    areas: np.ndarray  # m², per way they face (columns: FACING)

    def only(self, chosen: np.ndarray) -> Walls:
        return Walls(
            self.longitudes[chosen], self.latitudes[chosen], self.heights[chosen], self.areas[chosen]
        )

    def facing(self, bearings: np.ndarray) -> np.ndarray:
        """How much of each way's walls is seen from these bearings (their cosine; 0 from
        behind): one more dimension at the end, the ways."""
        return np.clip(np.cos(np.radians(bearings[..., None] - FACING_BEARINGS)), 0, None)


def walls_in(grid: Grid) -> Walls:
    tall_rows, tall_columns = np.nonzero(grid.built & (grid.standing >= TALL_M))
    inside = (
        (tall_rows > 0)
        & (tall_rows < grid.standing.shape[0] - 1)
        & (tall_columns > 0)
        & (tall_columns < grid.standing.shape[1] - 1)
    )
    rows, columns = tall_rows[inside], tall_columns[inside]
    top = grid.standing[rows, columns]
    # The top of each neighbour, seen from this pixel's ground.
    beside = np.stack(
        [
            grid.standing[rows + down, columns + right]
            + grid.ground[rows + down, columns + right]
            - grid.ground[rows, columns]
            for down, right, _ in FACING
        ],
        axis=1,
    )
    bottom = np.clip(np.nan_to_num(beside, nan=np.inf), 0, top[:, None])
    bottom = np.where(top[:, None] - bottom < SHOWING_M, top[:, None], bottom)
    _, latitudes = places_of_pixels(grid.box, columns, rows)
    pixel_m = np.array([ground_metres_per_pixel(latitude, grid.box.zoom) for latitude in latitudes])
    slices = []
    for low, high in pairwise(CUTS_M):
        foot = np.maximum(bottom, low)
        showing = np.clip(np.minimum(top, high)[:, None] - foot, 0, None)
        slices.append(grouped(grid, rows, columns, showing * pixel_m[:, None], foot + showing / 2))
    return joined(slices)


def joined(parts: list[Walls]) -> Walls:
    return Walls(
        np.concatenate([part.longitudes for part in parts]),
        np.concatenate([part.latitudes for part in parts]),
        np.concatenate([part.heights for part in parts]),
        np.concatenate([part.areas for part in parts]),
    )


def grouped(
    grid: Grid, rows: np.ndarray, columns: np.ndarray, areas: np.ndarray, middles: np.ndarray
) -> Walls:
    """Each group's walls: their areas added up, their place and height the average, each
    counting by its area."""
    across = grid.standing.shape[1] // CELL_PIXELS + 1
    names, group = np.unique((rows // CELL_PIXELS) * across + columns // CELL_PIXELS, return_inverse=True)

    def total(values: np.ndarray) -> np.ndarray:
        return np.bincount(group, weights=values, minlength=len(names))

    whole = areas.sum(axis=1)
    per_group = total(whole)
    seen = per_group > 0
    share = np.where(seen, per_group, 1)
    longitudes, latitudes = places_of_pixels(
        grid.box, total(columns * whole) / share, total(rows * whole) / share
    )
    heights = total((areas * middles).sum(axis=1)) / share
    by_way = np.stack([total(areas[:, way]) for way in range(len(FACING))], axis=1)
    return Walls(longitudes, latitudes, heights, by_way).only(seen)
