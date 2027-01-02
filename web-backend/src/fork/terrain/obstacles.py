"""Fork: what stands on the ground along a line of sight (sight.py): the terrain's
elevations are the bare ground (IGN's model in France), so buildings and trees are
added from the background map's own tiles (zoom 15: every building, forest and wood
areas). A building stands as high as the map says (OpenStreetMap, or IGN in France),
else as high as the line of sight's card says (5 m at first); trees as high as it says (15 m at first): the
background map has no tree heights. Each tile is decoded once (a spatial index over
its shapes) and kept a while: a line crosses many points of the same tile.

A building drawn with its parts (a nave, a spire) stands as they do, not as one block of
its tallest: as in the 3D view (web/src/fork/modules/buildings/parts.ts)."""

from __future__ import annotations

import math
from dataclasses import dataclass
from functools import lru_cache

import mapbox_vector_tile  # type: ignore[import-untyped]
import numpy as np
import shapely

from ..pmtiles_files import unzipped
from ..background import ARCHIVES, mvt

ZOOM = 15  # the background map's tiles holding every building
EXTENT = 4096  # a vector tile's coordinates across
# The only layers read: a town's tile decodes ten times faster without its others.
LAYERS = {"buildings", "landuse"}
FOREST_KINDS = ("forest", "wood")
CACHED_TILES = 256
# A part with more than this open under it (an arch, the Eiffel Tower's first floor)
# doesn't stop what passes below; with less (an arcade), it stands as if on the ground.
PASSAGE_M = 10.0


@dataclass(frozen=True)
class Obstacle:
    height: float  # metres above the ground
    kind: str  # "building", "trees", "" (nothing)
    assumed: bool = False  # the height taken where the map gives none


NOTHING = Obstacle(0.0, "")


@dataclass(frozen=True)
class Heights:
    """The heights taken where the map gives none (metres)."""

    trees: float = 15.0
    buildings: float = 5.0


@dataclass(frozen=True)
class Standing:
    """A building, a part of one or a wood in a tile: its kind, its height if the map
    gives one, and the height it starts at (a part on top of another)."""

    kind: str
    height: float | None
    base: float = 0.0

    def obstacle(self, heights: Heights) -> Obstacle:
        if self.height is not None:
            return Obstacle(self.height, self.kind)
        taken = heights.trees if self.kind == "trees" else heights.buildings
        return Obstacle(taken, self.kind, assumed=True)


def tallest(standing: list[Standing], heights: Heights) -> Obstacle:
    """The tallest of what stands at one place, reached from the ground up: a part over
    an open passage isn't; one over a gap smaller than what stands below it is (an openwork
    spire on its tower)."""
    top = NOTHING
    for each in sorted(standing, key=lambda s: s.base):
        obstacle = each.obstacle(heights)
        gap = each.base - top.height
        if gap <= max(PASSAGE_M, top.height) and obstacle.height > top.height:
            top = obstacle
    return top


def obstacles_at(points: list[tuple[float, float]], heights: Heights = Heights()) -> list[Obstacle]:
    """What stands at each point (lon, lat): the tallest building or trees there."""
    found = [NOTHING] * len(points)
    by_tile: dict[tuple[int, int], list[tuple[int, float, float]]] = {}
    for index, (lon, lat) in enumerate(points):
        x, y, px, py = tile_position(lon, lat)
        by_tile.setdefault((x, y), []).append((index, px, py))
    version = ARCHIVES.version()
    for (x, y), entries in by_tile.items():
        shapes = tile_shapes(x, y, version)
        if shapes is None:
            continue
        indexes = [index for index, _, _ in entries]
        standing = shapes.at([(px, py) for _, px, py in entries], heights)
        for index, obstacle in zip(indexes, standing):
            found[index] = obstacle
    return found


def tile_position(lon: float, lat: float) -> tuple[int, int, float, float]:
    """The zoom 15 tile a point is in, and where in it (the tile's own coordinates,
    0 to EXTENT, y down)."""
    n = 2**ZOOM
    fx = (lon + 180) / 360 * n
    fy = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    x, y = int(fx), int(fy)
    return x, y, (fx - x) * EXTENT, (fy - y) * EXTENT


@dataclass
class TileShapes:
    """A tile's buildings and trees, with an index over them."""

    shapes: list[shapely.Geometry]
    standing: list[Standing]
    tree: shapely.STRtree

    def at(self, positions: list[tuple[float, float]], heights: Heights = Heights()) -> list[Obstacle]:
        """The tallest obstacle at each position."""
        points = shapely.points(positions)
        there: list[list[Standing]] = [[] for _ in positions]
        point_index, shape_index = self.tree.query(points, predicate="within")
        for p, s in zip(point_index, shape_index):
            there[p].append(self.standing[s])
        return [tallest(standing, heights) if standing else NOTHING for standing in there]


@lru_cache(maxsize=CACHED_TILES)
def tile_shapes(x: int, y: int, version: str) -> TileShapes | None:
    """A tile's shapes, kept a while. `version`: the files' version, so a rebuilt map is
    read again."""
    return read_tile(x, y)


def read_tile(x: int, y: int) -> TileShapes | None:
    """A background tile's buildings and trees (None: no tile there)."""
    found = ARCHIVES.tile(ZOOM, x, y)
    if found is None:
        return None
    kept = mvt.keep(unzipped(found[0]), LAYERS)
    return shapes_of(mapbox_vector_tile.decode(kept, default_options={"y_coord_down": True}))


def shapes_of(layers: dict) -> TileShapes:
    """A decoded tile's buildings and forests, as obstacles."""
    shapes: list[shapely.Geometry] = []
    standing: list[Standing] = []
    for shape, properties in standing_buildings(layers.get("buildings", {}).get("features", [])):
        shapes.append(shape)
        base = metres(properties, "min_height") or 0.0
        standing.append(Standing("building", metres(properties, "height"), base))
    for feature in layers.get("landuse", {}).get("features", []):
        if feature["properties"].get("kind") in FOREST_KINDS:
            shapes.append(shapely.geometry.shape(feature["geometry"]))
            standing.append(Standing("trees", None))
    return TileShapes(shapes, standing, shapely.STRtree(shapes))


def standing_buildings(features: list[dict]) -> list[tuple[shapely.Geometry, dict]]:
    """The buildings without parts, and the others' parts (their shape, their
    properties)."""
    whole: list[tuple[shapely.Geometry, dict]] = []
    parts: list[tuple[shapely.Geometry, dict]] = []
    for feature in features:
        properties = feature["properties"]
        entry = (shapely.geometry.shape(feature["geometry"]), properties)
        if properties.get("kind") == "building":
            whole.append(entry)
        # Tagged building:part=no, it's an outline, not a part (the Eiffel Tower's).
        elif properties.get("kind") == "building_part" and properties.get("kind_detail") != "no":
            parts.append(entry)
    if not parts or not whole:
        return whole + parts
    # A point inside each part: its corners often lie on the building's own edge.
    inside = shapely.point_on_surface(np.array([shape for shape, _ in parts], dtype=object))
    outlines = shapely.STRtree([shape for shape, _ in whole])
    with_parts = set(outlines.query(inside, predicate="within")[1].tolist())
    return [entry for i, entry in enumerate(whole) if i not in with_parts] + parts


def metres(properties: dict, name: str) -> float | None:
    """A height the map gives, if it does."""
    value = properties.get(name)
    return float(value) if isinstance(value, int | float) and value > 0 else None
