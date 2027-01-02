"""Fork: what's around an area whose background map was made here from its
OpenStreetMap extract (zoomed_out.py): that map has only bare land outside its region,
so a tile the region's edge goes through would be blank past it (the tiles wholly
outside are the world map's: background/__init__.py, from the region kept in the
companion).

Such a tile's missing part is filled from the world map, whose last zoom is enlarged
(background/enlarged.py).
Served as the companion's: a layer filled here replaces the area's own, so it holds
both (background/__init__.py).
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import mapbox_vector_tile  # type: ignore[import-untyped]
import shapely
from pmtiles.tile import tileid_to_zxy, zxy_to_tileid

from ..background import WORLD, mvt
from ..background.enlarged import deepest, map_layers, past_the_area
from ..pmtiles_files import Archive, unzipped
from . import beyond_area
from . import zoomed_roads as roads
from .tiles import EXTENT, inner_box, tile_bounds, zipped

# The companion's (background/__init__.py) but the last: a zoom 15 tile is the smallest
# piece of a region there is.
ZOOMS = range(6, 15)
REGION_ZOOM = 15
# Bare land or open sea takes some 70 to 100 bytes: only tiles this small are read to know.
BARE_BYTES = 200


@lru_cache(maxsize=1024)  # the open sea's tiles are all the same
def is_bare(data: bytes) -> bool:
    """Whether a tile is as a map made here has them outside its region: nothing in it, or
    only land; or only a piece of sea, where the map's cut goes through."""
    if len(data) >= BARE_BYTES:
        return False
    tile = unzipped(data)
    names = mvt.names(tile)
    return names <= {"earth"} or (names == {"water"} and not is_all_sea(tile))


def is_all_sea(tile: bytes) -> bool:
    """Whether a tile's water covers it."""
    water = mapbox_vector_tile.decode(tile)["water"]["features"]
    shapes = [shapely.make_valid(shapely.geometry.shape(f["geometry"])) for f in water]
    return bool(shapely.covers(shapely.union_all(shapes), shapely.box(0, 0, EXTENT, EXTENT)))


def region_of(archive: Archive) -> shapely.Geometry:
    """Where a map has more than bare land, from its zoom 15 tiles; a field with nothing
    in it, all around it the region, is in it too."""
    first, last = zxy_to_tileid(REGION_ZOOM, 0, 0), zxy_to_tileid(REGION_ZOOM + 1, 0, 0)
    by_block: dict[tuple[int, int], list[tuple[int, int]]] = {}
    for entry in archive.entries():
        if not first <= entry.tile_id < last:
            continue
        if entry.length < BARE_BYTES and is_bare(archive.content(entry)):
            continue
        for tile_id in range(entry.tile_id, entry.tile_id + entry.run_length):
            _, x, y = tileid_to_zxy(tile_id)
            by_block.setdefault((x >> 5, y >> 5), []).append((x, y))
    # Block by block: a country's million tiles at once take far longer.
    blocks = [beyond_area.covered(tiles, REGION_ZOOM) for tiles in by_block.values()]
    parts = shapely.get_parts(beyond_area.united(blocks))
    return beyond_area.united([shapely.Polygon(part.exterior) for part in parts])


def partly_in(z: int, tiles: Iterable[tuple[int, int]], area: shapely.Geometry) -> list[tuple[int, int]]:
    """The tiles that are in an area, but not wholly."""
    shapely.prepare(area)
    found = []
    for x, y in tiles:
        inner = inner_box(z, x, y)
        if shapely.intersects(area, inner) and not shapely.contains(area, inner):
            found.append((x, y))
    return found


@dataclass
class Around:
    """What's around a region: the world map there."""

    world: Archive
    region: shapely.Geometry

    def near(self, z: int, x: int, y: int) -> Around:
        """For a tile and those in it: the region cut to it and a little more (a whole
        country's outline takes long to compare each tile with)."""
        west, south, east, north = tile_bounds(z, x, y)
        more = (east - west) / 8
        return Around(
            self.world,
            shapely.clip_by_rect(self.region, west - more, south - more, east + more, north + more),
        )

    def roads(self, z: int, tiles: Iterable[tuple[int, int]]) -> tuple[list, list]:
        """The world map's roads past the region in its tiles of a zoom."""
        return beyond_area.beyond_in(self.world, z, partly_in(z, tiles, self.region), self.region)

    def filled_tiles(self, own: Archive, z: int, tiles: Iterable[tuple[int, int]]) -> list[tuple[int, bytes]]:
        """A zoom's tiles partly in the region (tile id, gzip): the layers that had
        something missing, with the region's own features and the world map's past it."""
        # Where the companion has its own roads, they're filled with them (zoomed_out.py).
        left_out = {roads.LAYER} if z in roads.ZOOMS else set()
        out = []
        for x, y in partly_in(z, tiles, self.region):
            own_layers = dict(mvt.layers(unzipped(own.get(z, x, y) or b"")))
            filled = b""
            for layer in map_layers(self.world, *deepest(self.world, z, x, y)):
                missing = None if layer.name in left_out else past_the_area(layer, z, x, y, self.region)
                if missing:
                    filled += mvt.merged(own_layers.get(layer.name, b""), missing)
            if filled:
                out.append((zxy_to_tileid(z, x, y), zipped(filled)))
        return out


def around(background_map: Path, region: shapely.Geometry) -> Around | None:
    """None without the world map."""
    world = Archive.open(background_map.with_name(f"{WORLD}.pmtiles"))
    return Around(world, region) if world else None


def only_in(region: shapely.Geometry, tiles: list[tuple[int, bytes]]) -> list[tuple[int, bytes]]:
    """The tiles (tile id, gzip) that are in the region, wholly or not."""
    shapely.prepare(region)
    boxes = [inner_box(*tileid_to_zxy(tile_id)) for tile_id, _ in tiles]
    return [tile for tile, inside in zip(tiles, shapely.intersects(region, boxes)) if inside]
