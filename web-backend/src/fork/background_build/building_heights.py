"""Fork: buildings' heights from IGN's BD TOPO, one département's GeoPackage made into a
small file the background map's build looks heights up in (tools/basemap:
HeightFile.java, which reads what `write` writes; docs/plans/archive/signal-propagation.md).

The file, little-endian, one array after the other: a header (HEADER_FIELDS, 32-bit),
each cell's first entry (cells + 1), the entries (building numbers, by cell), each
building's first vertex (buildings + 1), its first vertex's longitude and latitude
(millionths of a degree), its height (decimetres, 16-bit), then every vertex as its
distance from its building's first one (longitude, latitude, 16-bit). A cell is
CELL micro-degrees across; a building is an entry of each cell its box touches.

    python -m src.fork.background_build.building_heights BDTOPO.gpkg fr-67.heights"""

from __future__ import annotations

import argparse
import sqlite3
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import shapely
from rasterio.warp import transform  # type: ignore[import-untyped]

MAGIC = 0x48_4D_49_4F  # "OIMH"
FORMAT_VERSION = 1
HEADER_FIELDS = ("magic", "version", "buildings", "vertices", "entries", "west", "south", "columns", "rows")
MICRO = 1_000_000  # micro-degrees in a degree
CELL = 2_000  # about 200 m
FARTHEST = 32_767  # the most a 16-bit distance holds: 3.6 km of latitude
LOWEST_M, HIGHEST_M = 1.0, 400.0  # a height outside is a mistake
IGN_PROJECTION, DEGREES = "EPSG:2154", "EPSG:4326"
# Not built yet: what stands there now is something else.
PLANNED = "En projet"
# A GeoPackage geometry: a header of 8 bytes and a box of 0, 4, 6, 6 or 8 numbers (its
# flags' bits 1 to 3 say which), then plain WKB.
GPKG_HEADER = 8
GPKG_BOX_BYTES = (0, 32, 48, 48, 64)


@dataclass(frozen=True)
class Buildings:
    """Outlines (outer rings; vertices in micro-degrees, one building after the other)
    and heights in metres."""

    vertices: np.ndarray  # (n, 2) int64: longitude, latitude
    first: np.ndarray  # each building's first vertex, and the end
    heights: np.ndarray


def wkb_of(blob: bytes) -> bytes:
    """A GeoPackage geometry's WKB."""
    return blob[GPKG_HEADER + GPKG_BOX_BYTES[blob[3] >> 1 & 7] :]


def read(gpkg: Path) -> Buildings:
    """The buildings with a height in one of IGN's GeoPackages."""
    with sqlite3.connect(f"file:{gpkg}?mode=ro", uri=True) as db:
        rows = db.execute(
            "SELECT geometrie, hauteur FROM batiment WHERE hauteur BETWEEN ? AND ? AND etat_de_l_objet <> ?",
            (LOWEST_M, HIGHEST_M, PLANNED),
        ).fetchall()
    shapes = shapely.from_wkb([wkb_of(shape) for shape, _ in rows])
    return outlines(shapes, np.array([height for _, height in rows], dtype=np.float64))


def outlines(shapes: np.ndarray, heights: np.ndarray) -> Buildings:
    """Multipolygons in IGN's projection as outer rings in degrees: one a polygon."""
    polygons, owner = shapely.get_parts(shapes, return_index=True)
    metres, ring = shapely.get_coordinates(shapely.get_exterior_ring(polygons), return_index=True)
    lon, lat = transform(IGN_PROJECTION, DEGREES, metres[:, 0], metres[:, 1])
    vertices = np.rint(np.column_stack([lon, lat]) * MICRO).astype(np.int64)
    first = np.searchsorted(ring, np.arange(len(polygons) + 1))
    return Buildings(vertices, first, heights[owner])


def without_giants(b: Buildings, distances: np.ndarray) -> Buildings:
    """Without the buildings too long for 16-bit distances (none in France)."""
    sizes = np.diff(b.first)
    longest = np.maximum.reduceat(np.abs(distances).max(axis=1), b.first[:-1])
    kept = longest <= FARTHEST
    if kept.all():
        return b
    first = np.concatenate([[0], np.cumsum(sizes[kept])])
    return Buildings(b.vertices[np.repeat(kept, sizes)], first, b.heights[kept])


def from_first(b: Buildings) -> np.ndarray:
    """Each vertex's distance from its building's first one."""
    return b.vertices - np.repeat(b.vertices[b.first[:-1]], np.diff(b.first), axis=0)


@dataclass(frozen=True)
class Grid:
    """The cells: the first one (in cells from 0° 0°), how many, each one's buildings."""

    west: int
    south: int
    columns: int
    rows: int
    starts: np.ndarray
    entries: np.ndarray


def grid_of(b: Buildings) -> Grid:
    low = np.minimum.reduceat(b.vertices, b.first[:-1]) // CELL
    high = np.maximum.reduceat(b.vertices, b.first[:-1]) // CELL
    west, south = low.min(axis=0)
    columns, rows = high.max(axis=0) - (west, south) + 1
    across, up = (high - low + 1).T
    # One line per building and cell its box touches.
    building = np.repeat(np.arange(len(low)), across * up)
    nth = np.arange(len(building)) - np.repeat(np.cumsum(across * up) - across * up, across * up)
    column = low[building, 0] - west + nth % across[building]
    row = low[building, 1] - south + nth // across[building]
    cell = row * columns + column
    order = np.argsort(cell, kind="stable")
    starts = np.searchsorted(cell[order], np.arange(columns * rows + 1))
    return Grid(int(west), int(south), int(columns), int(rows), starts, building[order])


def write(b: Buildings, out: Path) -> None:
    """The file, whole or not at all."""
    b = without_giants(b, from_first(b))
    grid = grid_of(b)
    count = len(b.heights)
    sizes = (count, len(b.vertices), len(grid.entries), grid.west, grid.south, grid.columns, grid.rows)
    partial = out.with_name(out.name + ".part")
    with partial.open("wb") as f:
        for numbers in (
            (MAGIC, FORMAT_VERSION, *sizes),
            grid.starts,
            grid.entries,
            b.first,
            *b.vertices[b.first[:-1]].T,
        ):
            f.write(np.asarray(numbers, dtype="<i4").tobytes())
        f.write(np.rint(b.heights * 10).astype("<i2").tobytes())
        f.write(from_first(b).astype("<i2").tobytes())
    partial.replace(out)


def main() -> None:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n")[0])
    parser.add_argument("gpkg", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    buildings = read(args.gpkg)
    write(buildings, args.out)
    print(f"{len(buildings.heights):,} buildings with a height -> {args.out.name}")


if __name__ == "__main__":
    main()
