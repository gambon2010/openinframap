"""Fork: a building's whole outline, from the background maps' zoom 15 tiles (the
only ones holding every building: lower zooms keep a few landmarks), also those
the browser hasn't loaded (a large building reaching off screen).

    /background/building/{id}?lon=&lat=     its whole outline (GeoJSON, in degrees):
        its pieces in the zoom 15 tiles around the point, joined. What My layers'
        copy takes.

A building crossing a tile edge is cut there, each piece a little over the edge:
pieces are cut back to their tile and joined by the building's id, so no seam
shows.
"""

from __future__ import annotations

import math
from collections.abc import Callable

import mapbox_vector_tile  # type: ignore[import-untyped]
import numpy as np
import shapely
from shapely import unary_union
from shapely.geometry import box, mapping, shape
from shapely.geometry.base import BaseGeometry
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from ..pmtiles_files import unzipped
from . import ARCHIVES
from .mvt import keep

FULL_ZOOM = 15
EXTENT = 4096
BUILDINGS_LAYER = "buildings"

# A zoom 15 tile's buildings (full_tile, or the same remembered).
TileReader = Callable[[int, int], list[dict]]


def full_tile(x: int, y: int) -> list[dict]:
    """The buildings of one zoom 15 tile, in its own coordinates (0 to EXTENT, y
    down): [] if no background map has it."""
    found = ARCHIVES.tile(FULL_ZOOM, x, y)
    if not found:
        return []
    # Its buildings only: decoding the roads, water and labels too took twice as long.
    buildings_only = keep(unzipped(found[0]), {BUILDINGS_LAYER})
    layers = mapbox_vector_tile.decode(buildings_only, default_options={"y_coord_down": True})
    return [
        f
        for f in layers.get(BUILDINGS_LAYER, {}).get("features", [])
        if f.get("properties", {}).get("kind") == "building" and f.get("id") is not None
    ]


def outline(
    building_id: int, lon: float, lat: float, most: int = 25, read_tile: TileReader | None = None
) -> dict | None:
    """A building's whole outline in degrees: its piece in the zoom 15 tile at the
    point, and in each neighbour its piece reaches the edge of (at most `most`
    tiles). None if it isn't there. `read_tile`: full_tile, or one that remembers
    tiles for a step reading many (indoor/link.py)."""
    read = read_tile or full_tile
    todo: list[tuple[int, int]] = [tile_of(lon, lat)]
    seen: set[tuple[int, int]] = set()
    parts: list[BaseGeometry] = []
    while todo and len(seen) < most:
        tx, ty = todo.pop()
        if (tx, ty) in seen:
            continue
        seen.add((tx, ty))
        for f in read(tx, ty):
            if int(f["id"]) != building_id:
                continue
            geom = area_only(shape(f["geometry"]))
            if geom.is_empty:
                continue
            parts.append(to_degrees(geom, tx, ty))
            minx, miny, maxx, maxy = geom.bounds
            for dx, dy, touches in (
                (-1, 0, minx <= 0),
                (1, 0, maxx >= EXTENT),
                (0, -1, miny <= 0),
                (0, 1, maxy >= EXTENT),
            ):
                if touches:
                    todo.append((tx + dx, ty + dy))
    if not parts:
        return None
    return mapping(unary_union(parts))


def tile_of(lon: float, lat: float, zoom: int = FULL_ZOOM) -> tuple[int, int]:
    """The tile a point is in (zoom 15 unless told)."""
    n = 2**zoom
    x = int((lon + 180) / 360 * n)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    return x, y


def tiles_over(bounds: tuple[float, float, float, float]) -> list[tuple[int, int]]:
    """The zoom 15 tiles covering a box (west, south, east, north, degrees)."""
    west, south, east, north = bounds
    x0, y0 = tile_of(west, north)
    x1, y1 = tile_of(east, south)
    return [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]


def area_only(geom: BaseGeometry) -> BaseGeometry:
    """A piece cut back to its tile, its areas only: cutting a shape can leave a
    line or a point along the edge as well."""
    geom = (geom if geom.is_valid else geom.buffer(0)).intersection(box(0, 0, EXTENT, EXTENT))
    if geom.geom_type in ("Polygon", "MultiPolygon"):
        return geom
    areas = [g for g in getattr(geom, "geoms", []) if g.geom_type in ("Polygon", "MultiPolygon")]
    return unary_union(areas) if areas else box(0, 0, 0, 0)


def to_degrees(geom: BaseGeometry, tx: int, ty: int, zoom: int = FULL_ZOOM) -> BaseGeometry:
    """A tile's coordinates (0 to EXTENT, y down) as degrees (zoom 15 unless told)."""
    n = 2**zoom

    def degrees(points: np.ndarray) -> np.ndarray:
        lon = (tx + points[:, 0] / EXTENT) / n * 360 - 180
        lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (ty + points[:, 1] / EXTENT) / n))))
        return np.column_stack([lon, lat])

    return shapely.transform(geom, degrees)


async def building_outline(request: Request) -> Response:
    try:
        building_id = int(request.path_params["id"])
        lon, lat = float(request.query_params["lon"]), float(request.query_params["lat"])
    except (KeyError, ValueError):
        return JSONResponse({"error": "id, lon and lat"}, status_code=400)
    found = await run_in_threadpool(outline, building_id, lon, lat)
    if not found:
        return JSONResponse({"error": "No such building there"}, status_code=404)
    return JSONResponse({"type": "Feature", "id": building_id, "geometry": found, "properties": {}})


routes = [
    Route("/background/building/{id}", building_outline),
]
