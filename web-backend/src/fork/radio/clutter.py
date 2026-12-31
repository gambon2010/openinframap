"""Fork: what stands on the ground (trees, buildings) as a grid lying on the terrain's
pixels, one square per terrain tile of its finest zoom, read from the background map by the
line of sight's own reader (terrain/obstacles.py). Each pixel holds its middle's height in
decimetres, or that the map gives none: the height to take there is chosen later, so
changing it reads nothing again.

A square is kept as a file once made (data/map/radio/<version of the background map>-<EDITION>/): the
first radio in an area waits for them, the next ones don't. From a
read-only drive they're only kept in memory."""

from __future__ import annotations

import os
import shutil
import uuid
import zlib
from collections.abc import Callable
from concurrent.futures import ProcessPoolExecutor, as_completed
from functools import lru_cache
from multiprocessing import get_context
from pathlib import Path

import numpy as np
import shapely

from ..background import ARCHIVES
from ..paths import RADIO_DIR
from ..terrain import obstacles
from ..terrain.elevations import FINEST_ZOOM, TILE_PIXELS

# A terrain tile holds this many background tiles across, each this many pixels wide.
PARTS = 2 ** (obstacles.ZOOM - FINEST_ZOOM)
PART_PIXELS = TILE_PIXELS // PARTS
# To raise when the squares are made differently: those kept from before are made again.
EDITION = 2
# Pixels whose height the map doesn't give.
TREES, BUILDING = 65535, 65534
DECIMETRES = 10
TALLEST_DM = BUILDING - 1
# Only to tell which is the tallest where the map gives no height.
ANY_HEIGHTS = obstacles.Heights()
# Squares kept (0.5 MB each): 60 km across, twice.
CACHED_SQUARES = 256
# Processes making squares, about 250 MB each; starting them takes about 2 s, not worth it for a few squares.
PROCESSES = max(1, min(8, (os.cpu_count() or 2) - 2))
WORTH_PROCESSES = 20

# Called with how much is done, 0 to 1; what it raises stops the work.
Progress = Callable[[float], None]


def part_of(progress: Progress, index: int, count: int) -> Progress:
    """The progress of one of `count` pieces of work, as a share of them all."""
    return lambda share: progress((index + share) / count)


@lru_cache(maxsize=CACHED_SQUARES)
def square(x: int, y: int, version: str) -> np.ndarray:
    """What stands on a terrain tile (its finest zoom's x and y). `version`: the background
    map's, so a rebuilt one is read again."""
    file = RADIO_DIR / version / f"{x}-{y}.z"
    if file.exists():
        flat = np.frombuffer(zlib.decompress(file.read_bytes()), dtype=np.uint16)
        return flat.reshape(TILE_PIXELS, TILE_PIXELS)
    grid = made(x, y)
    if is_writable():
        keep(file, grid)
    return grid


def keep(file: Path, grid: np.ndarray) -> None:
    """Written whole or not at all: another request may be reading."""
    file.parent.mkdir(exist_ok=True)
    partial = file.with_name(f"{file.name}.{uuid.uuid4().hex}.partial")
    partial.write_bytes(zlib.compress(grid.tobytes(), level=1))
    partial.replace(file)


def is_writable() -> bool:
    """Not when the app runs from an external drive."""
    return os.access(RADIO_DIR, os.W_OK)


def prepare(squares: list[tuple[int, int]], progress: Progress = lambda share: None) -> None:
    """Make the files of these squares that aren't there, several processes at once: reading
    vector tiles keeps Python busy, so threads would wait for each other."""
    current = version()
    if not is_writable():
        return
    remove_older(current)
    missing = [(x, y) for x, y in squares if not (RADIO_DIR / current / f"{x}-{y}.z").exists()]
    if len(missing) < WORTH_PROCESSES:
        return
    with ProcessPoolExecutor(PROCESSES, mp_context=get_context("spawn")) as pool:
        jobs = [pool.submit(make_file, x, y, current) for x, y in missing]
        try:
            for done, job in enumerate(as_completed(jobs), 1):
                job.result()
                progress(done / len(jobs))
        except BaseException:
            pool.shutdown(cancel_futures=True)
            raise


def make_file(x: int, y: int, version: str) -> None:
    keep(RADIO_DIR / version / f"{x}-{y}.z", made(x, y))


def remove_older(current: str) -> None:
    """The squares of the background map there was before."""
    for folder in RADIO_DIR.iterdir():
        if folder.name != current:
            shutil.rmtree(folder, ignore_errors=True)


def made(x: int, y: int) -> np.ndarray:
    grid = np.zeros((TILE_PIXELS, TILE_PIXELS), dtype=np.uint16)
    for row in range(PARTS):
        for column in range(PARTS):
            shapes = obstacles.read_tile(x * PARTS + column, y * PARTS + row)
            if shapes is None or not shapes.shapes:
                continue
            top, left = row * PART_PIXELS, column * PART_PIXELS
            grid[top : top + PART_PIXELS, left : left + PART_PIXELS] = drawn(shapes)
    return grid


def drawn(shapes: obstacles.TileShapes) -> np.ndarray:
    """A background tile's part of the grid."""
    pixels, covering = shapes.tree.query(pixel_middles(), predicate="within")
    codes = np.array([code(standing.obstacle(ANY_HEIGHTS)) for standing in shapes.standing], dtype=np.uint16)
    grid = np.zeros(PART_PIXELS**2, dtype=np.uint16)
    grid[pixels] = codes[covering]
    # Where several stand at one place (a part on top of another), the tallest of them.
    shared = np.flatnonzero(np.bincount(pixels, minlength=len(grid)) > 1)
    order = np.argsort(pixels, kind="stable")
    starts = np.searchsorted(pixels[order], shared)
    ends = np.searchsorted(pixels[order], shared, side="right")
    for pixel, start, end in zip(shared, starts, ends):
        there = [shapes.standing[i] for i in covering[order[start:end]]]
        grid[pixel] = code(obstacles.tallest(there, ANY_HEIGHTS))
    return grid.reshape(PART_PIXELS, PART_PIXELS)


@lru_cache(maxsize=1)
def pixel_middles() -> np.ndarray:
    """The middles of a part's pixels, in the background tile's coordinates, row by row."""
    middles = (np.arange(PART_PIXELS) + 0.5) * obstacles.EXTENT / PART_PIXELS
    across, down = np.meshgrid(middles, middles)
    return shapely.points(across.ravel(), down.ravel())


def code(obstacle: obstacles.Obstacle) -> int:
    if obstacle.assumed:
        return TREES if obstacle.kind == "trees" else BUILDING
    return min(round(obstacle.height * DECIMETRES), TALLEST_DM)


def in_metres(codes: np.ndarray, assumed: obstacles.Heights) -> np.ndarray:
    """The heights, with those the map doesn't give taken as said."""
    metres = codes.astype(np.float32) / DECIMETRES
    metres[codes == TREES] = assumed.trees
    metres[codes == BUILDING] = assumed.buildings
    return metres


def version() -> str:
    return f"{ARCHIVES.version()}-{EDITION}"
