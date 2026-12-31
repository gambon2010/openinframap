"""Fork: the ground around a radio, and what stands on it, as one grid of the terrain's own
pixels (web Mercator), read at any points of it."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from ..terrain import files, obstacles
from ..terrain.elevations import FINEST_ZOOM, TILE_PIXELS, neighbour
from . import clutter
from .clutter import Progress


@dataclass(frozen=True)
class Box:
    """Terrain tiles at a zoom, from the first to the last included."""

    zoom: int
    left: int
    top: int
    right: int
    bottom: int

    @property
    def tiles(self) -> list[tuple[int, int]]:
        rows, columns = range(self.top, self.bottom + 1), range(self.left, self.right + 1)
        return [(x, y) for y in rows for x in columns]


@dataclass(frozen=True)
class Grid:
    box: Box
    ground: np.ndarray  # metres above the sea; NaN: no terrain there
    standing: np.ndarray  # metres above the ground
    built: np.ndarray  # whether what stands is a building

    def pixels(self, longitudes: np.ndarray, latitudes: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """Where these places are in the grid (columns and rows, with their fractions)."""
        columns, rows = world_pixels(longitudes, latitudes, self.box.zoom)
        return columns - self.box.left * TILE_PIXELS, rows - self.box.top * TILE_PIXELS

    def ground_at(self, longitudes: np.ndarray, latitudes: np.ndarray) -> np.ndarray:
        """The ground there, between the four pixels around: a radio at 1.5 m would
        otherwise be hidden by the steps from one pixel to the next."""
        columns, rows = self.pixels(longitudes, latitudes)
        height, width = self.ground.shape
        # A pixel's height is its middle's.
        across = np.clip(columns - 0.5, 0, width - 1.001)
        down = np.clip(rows - 0.5, 0, height - 1.001)
        c, r = across.astype(int), down.astype(int)
        fx, fy = across - c, down - r
        above = self.ground[r, c] * (1 - fx) + self.ground[r, c + 1] * fx
        below = self.ground[r + 1, c] * (1 - fx) + self.ground[r + 1, c + 1] * fx
        return above * (1 - fy) + below * fy

    def standing_at(self, longitudes: np.ndarray, latitudes: np.ndarray) -> np.ndarray:
        """The height of what stands there: the pixel's own, a wall being no slope."""
        columns, rows = self.pixels(longitudes, latitudes)
        height, width = self.standing.shape
        return self.standing[
            np.clip(rows.astype(int), 0, height - 1), np.clip(columns.astype(int), 0, width - 1)
        ]


def world_pixels(longitudes: np.ndarray, latitudes: np.ndarray, zoom: int) -> tuple[np.ndarray, np.ndarray]:
    """These places in the terrain's pixels across the whole world."""
    across = TILE_PIXELS * 2**zoom
    columns = (np.asarray(longitudes) + 180) / 360 * across
    rows = (0.5 - np.arcsinh(np.tan(np.radians(latitudes))) / (2 * np.pi)) * across
    return columns, rows


def places_of_pixels(box: Box, columns: np.ndarray, rows: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """The longitudes and latitudes of a grid's pixels' middles."""
    across = TILE_PIXELS * 2**box.zoom
    longitudes = (columns + 0.5 + box.left * TILE_PIXELS) / across * 360 - 180
    turned = np.pi * (1 - 2 * (rows + 0.5 + box.top * TILE_PIXELS) / across)
    return longitudes, np.degrees(np.arctan(np.sinh(turned)))


def box_around(longitudes: np.ndarray, latitudes: np.ndarray, zoom: int) -> Box:
    """The tiles holding all these places."""
    columns, rows = world_pixels(longitudes, latitudes, zoom)
    return Box(
        zoom,
        int(columns.min() // TILE_PIXELS),
        int(rows.min() // TILE_PIXELS),
        int(columns.max() // TILE_PIXELS),
        int(rows.max() // TILE_PIXELS),
    )


def read_grid(box: Box, assumed: obstacles.Heights | None, progress: Progress = lambda share: None) -> Grid:
    """The ground of these tiles, and what stands on it (`assumed`: the heights taken where
    the map gives none; None: the ground alone)."""
    shape = (
        (box.bottom - box.top + 1) * TILE_PIXELS,
        (box.right - box.left + 1) * TILE_PIXELS,
    )
    ground = np.full(shape, np.nan, dtype=np.float32)
    standing = np.zeros(shape, dtype=np.float32)
    built = np.zeros(shape, dtype=bool)
    version = files.TERRAIN_FILES.version()
    if assumed is not None:
        clutter.prepare(squares_of(box), progress)
    for x, y in box.tiles:
        heights = neighbour(box.zoom, x, y, version)
        if heights is None:
            continue
        top, left = (y - box.top) * TILE_PIXELS, (x - box.left) * TILE_PIXELS
        there = slice(top, top + TILE_PIXELS), slice(left, left + TILE_PIXELS)
        ground[there] = heights
        if assumed is not None:
            codes = standing_codes(box.zoom, x, y)
            standing[there] = clutter.in_metres(codes, assumed)
            built[there] = (codes > 0) & (codes != clutter.TREES)
    return Grid(box, ground, standing, built)


def squares_of(box: Box) -> list[tuple[int, int]]:
    """The finest zoom's tiles these are made of."""
    parts = 2 ** (FINEST_ZOOM - box.zoom)
    return [(x * parts + i, y * parts + j) for x, y in box.tiles for j in range(parts) for i in range(parts)]


def standing_codes(zoom: int, x: int, y: int) -> np.ndarray:
    """What stands on a terrain tile: at a coarser zoom than the finest, one pixel in two (or
    four...) of its squares, so a town keeps its share of streets and roofs."""
    parts = 2 ** (FINEST_ZOOM - zoom)
    version = clutter.version()
    rows = [
        np.hstack(
            [clutter.square(x * parts + i, y * parts + j, version)[::parts, ::parts] for i in range(parts)]
        )
        for j in range(parts)
    ]
    return np.vstack(rows)
