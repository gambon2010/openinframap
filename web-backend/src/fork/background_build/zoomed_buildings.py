"""Fork: the buildings zoomed out (zooms 12 to 14), from a background map's zoom 15
tiles, for its companion (zoomed_out.py), layer LAYER.

Protomaps' tiles hold every building only at zoom 15: below, its tile build merges
neighbouring buildings into blocks and keeps the big blocks (the background map's
pale city texture). The companion has the buildings big enough to see at each zoom
(MIN_AREA_M2). A zoom 12 block at a time (its 64 zoom 15 tiles): a building cut at
tile edges comes in pieces, joined by its id, then measured; from one list of
buildings come the block's zoom 12, 13 and 14 tiles.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import shapely
from shapely import unary_union
from shapely.geometry.base import BaseGeometry

from .tiles import PIXELS, TileLayer, children, ground_stretch, layer_tiles, tile_size

LAYER = "buildings_large"
SOURCE_LAYER = "buildings"  # the background map's
# A building's height there, and "ign" when it's IGN's (tools/basemap: BuildingHeights).
HEIGHT = ("height", "height_source")
FULL_ZOOM = 15
BLOCK_ZOOM = 12
# The smallest building shown at each zoom: about 4 pixels across there (Planetiler's
# minimum pixel size, `setMinPixelSize`, as an area; its `mergeNearbyPolygons` would
# merge them into blocks, which is what the background map's own tiles already do).
MIN_AREA_M2 = {12: 10_000, 13: 2_500, 14: 600}
ZOOMS = tuple(MIN_AREA_M2)


def used(feature: dict[str, Any]) -> bool:
    """A whole building (not a part), with an id to join its pieces by."""
    return feature.get("properties", {}).get("kind") == "building" and feature.get("id") is not None


def block_buildings(tiles: dict[tuple[int, int], dict[str, Any]], bx: int, by: int) -> list[dict[str, Any]]:
    """The buildings of a zoom 12 block, whole (their pieces joined), in web Mercator,
    with their area on the ground: those big enough to show at some zoom. `tiles`:
    the block's zoom 15 tiles, decoded in metres, by (x, y)."""
    pieces: dict[int, list[BaseGeometry]] = {}
    heights: dict[int, dict[str, Any]] = {}
    for x, y in children(BLOCK_ZOOM, bx, by, FULL_ZOOM):
        for f in tiles.get((x, y), {}).get(SOURCE_LAYER, {}).get("features", []):
            props = f.get("properties", {})
            if not used(f):
                continue
            geom = f["geometry"]
            if geom.is_empty:
                continue
            pieces.setdefault(int(f["id"]), []).append(geom if geom.is_valid else geom.buffer(0))
            if "height" in props:
                heights[int(f["id"])] = {name: props[name] for name in HEIGHT if name in props}
    stretch = ground_stretch(BLOCK_ZOOM, by) ** 2
    smallest = min(MIN_AREA_M2.values())
    found = []
    for building_id, parts in pieces.items():
        geom = parts[0] if len(parts) == 1 else unary_union(parts)
        area = geom.area * stretch
        if area >= smallest and geom.geom_type in ("Polygon", "MultiPolygon"):
            found.append(
                {"id": building_id, "geom": geom, "area": area, "height": heights.get(building_id, {})}
            )
    return found


def block_tiles(buildings: list[dict[str, Any]], bx: int, by: int) -> list[tuple[int, bytes]]:
    """The block's tiles at zooms 12 to 14 (tile id, gzip), each with the buildings
    big enough for its zoom, simplified to about a pixel. Tiles with none are left
    out."""
    out = []
    for z in ZOOMS:
        big = [b for b in buildings if b["area"] >= MIN_AREA_M2[z]]
        if not big:
            continue
        shapes = np.array([b["geom"] for b in big], dtype=object)
        simple = shapely.simplify(shapes, tile_size(z) / PIXELS, preserve_topology=True)
        layer = TileLayer(LAYER, simple, [properties(b) for b in big], ids=[b["id"] for b in big])
        out += layer_tiles(layer, z, children(BLOCK_ZOOM, bx, by, z))
    return out


def properties(building: dict[str, Any]) -> dict[str, Any]:
    """What the map reads of a building: its kind, area and height when known."""
    return {"kind": "building", "area_m2": round(building["area"])} | building["height"]
