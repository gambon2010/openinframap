"""Fork: the background map's tiles (roads, buildings, water, place names), from
the background maps downloaded into data/map/offline-maps/<area>.pmtiles (Protomaps'
world map cut to an area: scripts/offline_maps/extract.py).

/background/{z}/{x}/{y}.mvt answers each tile from the first file that has it,
so several areas show together. A tile along a border is in both areas' files
(a tile is a whole square), the same tile when they come from the same
Protomaps edition: it's sent once, nothing is drawn twice. Files are tried
newest edition first (the build in <area>.json), the whole world's last (the
fallback). No file has it: 204, an empty tile, as pmtiles serve answers.

A map made here has only bare land around its region: zoomed out, a tile reaching past
it is the world map's, else the countries around would be blank. Closer than the world
map goes, a tile no area has anything in is a piece of the world's, enlarged
(enlarged.py); the tiles the region's edge goes through are the companion's
(background_build/neighbours.py).

At zooms 6 to 15, the tile of the area's companion, <area>.zoomed-out.pmtiles
(what the background map leaves out zoomed out, zoomed_out.py), is appended to
it: a tile is a list of layers, so the two laid end to end are one tile with the
layers of both. The companion's roads replace the background map's (its roads
layer is dropped, mvt.py): the same roads, with what Protomaps leaves out there.

The satellite imagery files (*.sat-*.pmtiles) are served by imagery.py. Each
file's index is cached (pmtiles_files.py), and files are picked up again when they change (no restart)."""

from __future__ import annotations

import gzip
import json
from functools import lru_cache
from pathlib import Path

import shapely
from starlette.requests import Request
from starlette.responses import Response
from starlette.routing import Route

from ..paths import OFFLINE_MAPS_DIR
from ..pmtiles_files import Archive, ArchiveFolder, is_gzip, unzipped
from ..tile_answers import tile_response
from ..background_build.tiles import inner_box
from . import mvt
from .enlarged import enlarged

WORLD = "world"
MEDIA_TYPE = "application/vnd.mapbox-vector-tile"
# What the background map leaves out zoomed out: <area>.zoomed-out.pmtiles, these
# zooms (zoomed_out.py).
COMPANION = ".zoomed-out.pmtiles"
COMPANION_ZOOMS = range(6, 16)
# A tile is wholly in an area if the area has all its tiles of this zoom (8 km wide).
COVERAGE_ZOOM = 12


def is_background_map(path: Path) -> bool:
    """<area>.pmtiles: not satellite imagery (<area>.sat-*), a companion
    (<area>.zoomed-out.pmtiles), nor a partial download."""
    return path.suffix == ".pmtiles" and "." not in path.stem and not path.name.startswith(".")


def companion_of(background_map: Path) -> Path:
    return background_map.with_name(background_map.stem + COMPANION)


def edition_of(path: Path) -> str:
    """Protomaps' build a file was cut from (its manifest: "20261014.pmtiles")."""
    return manifest_value(path, "build").removesuffix(".pmtiles")


def made_here(path: Path) -> bool:
    """Whether a map was made from its region's OpenStreetMap extract
    (scripts/offline_maps/basemap.py): nothing outside the region."""
    return manifest_value(path, "made_from") == "openstreetmap"


def manifest_value(path: Path, key: str) -> str:
    """A text in a background map's manifest; "" if it has none."""
    try:
        return json.loads(path.with_suffix(".json").read_text()).get(key, "")
    except (OSError, ValueError, AttributeError):
        return ""


@lru_cache(maxsize=256)
def edition(path: Path, stamp: tuple[float, int]) -> str:
    """A background map's edition, read once per version of the file (`stamp`)."""
    return edition_of(path)


@lru_cache(maxsize=4096)
def covers(archive: Archive, z: int, x: int, y: int) -> bool:
    """Whether an area's map has all of a tile, not only the part in its region."""
    deeper = max(0, min(COVERAGE_ZOOM, archive.header["max_zoom"]) - z)
    size = 1 << deeper
    return all(
        archive.has(z + deeper, x * size + across, y * size + down)
        for across in range(size)
        for down in range(size)
    )


# The companion's metadata key of a map made here: its region (WKB, web Mercator metres).
REGION = "region"


@lru_cache(maxsize=16)
def region_of(companion: Archive) -> shapely.Geometry | None:
    """Where a map made here has anything; None for one cut from Protomaps' world, whose
    tiles are whole."""
    wkb = companion.metadata().get(REGION)
    if not wkb:
        return None
    region = shapely.from_wkb(wkb)
    shapely.prepare(region)
    return region


class Archives:
    """The background map files in a folder, in the order they're tried, and their
    companions."""

    def __init__(self, folder: Path):
        self.files = ArchiveFolder(folder, lambda p: is_background_map(p) or p.name.endswith(COMPANION))

    def ordered(self) -> list[Archive]:
        """The background maps (not their companions): newest edition first (unknown
        last), the whole world last of all."""
        archives = sorted(
            (a for a in self.files.archives() if is_background_map(a.path)), key=lambda a: a.area
        )
        archives.sort(key=lambda a: edition(a.path, a.stamp), reverse=True)
        archives.sort(key=lambda a: a.area == WORLD)
        return archives

    def version(self) -> str:
        """The tiles' ETag (ArchiveFolder.version)."""
        return self.files.version()

    def tile(self, z: int, x: int, y: int) -> tuple[bytes, Archive] | None:
        archives = self.ordered()
        world = archives[-1] if archives and archives[-1].area == WORLD else None
        for archive in archives:
            data = archive.get(z, x, y)
            if not data:
                continue
            if world and self.is_past_the_region(archive, z, x, y):
                continue
            extra = self.companion_tile(archive, z, x, y)
            if world and not covers(archive, z, x, y):
                data = world.get(z, x, y) or data
            return with_companion(data, extra) if extra else data, archive
        for archive in archives:
            # No background tile there (Protomaps leaves a few out), the companion's
            # still: its tile alone.
            extra = self.companion_tile(archive, z, x, y)
            if extra:
                return extra, archive
        beyond = world and enlarged(world, z, x, y)
        return (beyond, world) if world and beyond else None

    def companion(self, archive: Archive) -> Archive | None:
        return self.files.get(companion_of(archive.path))

    def is_past_the_region(self, archive: Archive, z: int, x: int, y: int) -> bool:
        """Whether a tile of a map made here is wholly outside its region: bare land
        there, or nothing in the sea."""
        companion = self.companion(archive)
        region = region_of(companion) if companion else None
        return region is not None and not shapely.intersects(region, inner_box(z, x, y))

    def companion_tile(self, archive: Archive, z: int, x: int, y: int) -> bytes | None:
        companion = self.companion(archive) if z in COMPANION_ZOOMS else None
        return companion.get(z, x, y) if companion else None


def with_companion(data: bytes, extra: bytes) -> bytes:
    """A tile with its area's companion tile appended (both unzipped, then zipped again
    as the area's tiles are), the companion's layers replacing the tile's of the same
    name (its roads)."""
    extra = unzipped(extra)
    replaced = {name for name, _ in mvt.layers(extra)}
    joined = mvt.drop(unzipped(data), replaced) + extra
    return gzip.compress(joined, compresslevel=1, mtime=0) if is_gzip(data) else joined


ARCHIVES = Archives(OFFLINE_MAPS_DIR)


def background_tile_data(z: int, x: int, y: int) -> bytes | None:
    found = ARCHIVES.tile(z, x, y)
    return found[0] if found else None


async def background_tile(request: Request) -> Response:
    return await tile_response(request, ARCHIVES.version, background_tile_data, MEDIA_TYPE)


routes = [Route("/background/{z}/{x}/{y}.mvt", background_tile)]
