"""Fork: a map's tile past its last zoom: the piece of its last zoom's tile there,
enlarged. For the world map (to zoom 8) around the areas downloaded: the browser enlarges
a tile itself only past the last zoom of all the maps together, and an empty answer is
a blank square to it.

Serves the tiles wholly outside the areas (__init__.py); the build fills those an
area's edge goes through (background_build/neighbours.py)."""

from __future__ import annotations

from functools import lru_cache
from typing import Any

import mapbox_vector_tile  # type: ignore[import-untyped]
import numpy as np
import shapely

from ..background_build.tiles import BUFFER, EXTENT, TileLayer, in_tile_units, tile_bounds
from ..pmtiles_files import Archive, unzipped

# Tiles kept taken apart: a screen's worth of countries, a few MB each.
CACHED_TILES = 8
NO_AREA = shapely.Polygon()


def enlarged(archive: Archive, z: int, x: int, y: int) -> bytes | None:
    """A tile past a map's last zoom (not zipped); None if the map has nothing there."""
    layers = map_layers(archive, *deepest(archive, z, x, y))
    return b"".join(past_the_area(layer, z, x, y, NO_AREA) or b"" for layer in layers) or None


def deepest(archive: Archive, z: int, x: int, y: int) -> tuple[int, int, int]:
    """The tile a map shows here: past its last zoom (the world map's: 8), that
    zoom's, enlarged."""
    shift = max(0, z - archive.header["max_zoom"])
    return z - shift, x >> shift, y >> shift


@lru_cache(maxsize=CACHED_TILES)
def map_layers(archive: Archive, z: int, x: int, y: int) -> list[TileLayer]:
    """A tile's layers, their shapes in metres."""
    data = archive.get(z, x, y)
    if not data:
        return []
    tile = mapbox_vector_tile.decode(unzipped(data), default_options={"y_coord_down": True})
    west, _, east, north = tile_bounds(z, x, y)
    scale = (east - west) / EXTENT
    found = []
    for name, layer in tile.items():
        features = layer["features"]
        in_units = [shapely.geometry.shape(f["geometry"]) for f in features]
        in_metres = shapely.transform(in_units, lambda xy: xy * [scale, -scale] + [west, north])
        shapes = shapely.make_valid(np.array(in_metres, dtype=object))
        found.append(TileLayer(name, shapes, [f["properties"] for f in features]))
    return found


def past_the_area(layer: TileLayer, z: int, x: int, y: int, area: shapely.Geometry) -> bytes | None:
    """A layer's features in the part of a tile the area hasn't, encoded."""
    bounds = tile_bounds(z, x, y)
    margin = BUFFER / EXTENT * (bounds[2] - bounds[0])
    outside = shapely.difference(shapely.box(*bounds).buffer(margin, join_style="mitre"), area)
    found = np.sort(layer.tree.query(outside, predicate="intersects"))
    features: list[dict[str, Any]] = []
    cut = in_tile_units(shapely.intersection(layer.shapes[found], outside), bounds)
    for i, shape in zip(found, cut):
        # An area cut along its edge can leave lines and points too: only its kind.
        parts = shapely.get_parts(shape)
        kept = parts[shapely.get_dimensions(parts) == shapely.get_dimensions(layer.shapes[i])]
        features += [{"geometry": part, "properties": layer.props[i]} for part in kept]
    if not features:
        return None
    return mapbox_vector_tile.encode(
        [{"name": layer.name, "features": features}], default_options={"extents": EXTENT}
    )
