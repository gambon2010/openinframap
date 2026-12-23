"""IGN's aerial photos: a département's images made into web tiles (WebP), by GDAL in
Docker."""

from __future__ import annotations

import os
import shutil
from pathlib import Path

from .. import docker
from ..departements import DEPARTEMENTS
from ..download import MBTiles
from ..sources import AERIAL_FIRST_ZOOM, EARTH_CIRCUMFERENCE_M, SOURCES
from ..tiles import tile_bounds

# WebP quality of the tiles: smaller than IGN's JPEG, still sharp.
QUALITY = 75
# Threads making tiles at once: with all 32 cores, gdal raster tile fails to
# write a tile every few thousand ("Unable to create WEBP file", three times in a
# row on Bas-Rhin); 8 never did, and is nearly as fast.
TILE_THREADS = min(8, os.cpu_count() or 8)
# GDAL 3.11 for `gdal raster tile` (every core, every zoom); Sentinel-2 stays on
# sources.GDAL_IMAGE.
TILER_IMAGE = "ghcr.io/osgeo/gdal:alpine-small-3.11.4"
# A tile's side.
TILE_PIXELS = 256
# How often each zoom is tried (see pipeline).
TILE_TRIES = 3


def pipeline(maxzoom: int, minzoom: int = AERIAL_FIRST_ZOOM) -> str:
    """The GDAL commands (run in `work`, the images listed in images.txt) that make
    the département's tiles into tiles-z<maxzoom>/z/x/y.webp. First one image of it
    all, reprojected to the web map at the last zoom's resolution (GDAL reads each
    JPEG 2000 at the reduced resolution it needs, on every core; JPEG inside, with
    transparency outside the photos). Then each zoom straight from that image, on
    every core (gdal raster tile, GDAL 3.11): a lower zoom made from the tiles
    above it would read them while they're being written.
    Measured on Paris (13 images of 5 km, zoom 17): 1 min 18 s; the virtual mosaic
    of the images reprojected on the fly took over 15 min (each image read whole at
    20 cm).
    Run again after it stopped, it goes on: the reprojected image is kept once
    complete (written under another name until then), and a zoom's tiles already
    made are kept (--resume). gdal raster tile now and then fails to write one
    tile ("Unable to create WEBP file", its threads tripping over each other), less
    so with fewer threads (TILE_THREADS): each zoom is tried up to three times, the
    next tries making only what's missing."""
    warped, tiles = f"warped-z{maxzoom}.tif", f"tiles-z{maxzoom}"
    zooms = range(maxzoom, minzoom - 1, -1)
    return " && ".join(
        [
            f"{{ [ -f {warped} ] || {reproject_command(maxzoom, 'partial.tif')}; }}",
            f"{{ [ -f {warped} ] || mv partial.tif {warped}; }}",
            *(zoom_command(zoom, warped, tiles) for zoom in zooms),
            f"rm {warped}",
        ]
    )


def reproject_command(maxzoom: int, out: str) -> str:
    """The images as one, on the web map at a zoom's resolution."""
    resolution = EARTH_CIRCUMFERENCE_M / TILE_PIXELS / 2**maxzoom
    return (
        "gdalwarp -q -multi -wo NUM_THREADS=ALL_CPUS "
        f"-t_srs EPSG:3857 -tr {resolution} {resolution} -r bilinear -dstalpha "
        "-co TILED=YES -co COMPRESS=JPEG -co JPEG_QUALITY=90 -co BIGTIFF=YES "
        f"--optfile images.txt -overwrite {out}"
    )


def zoom_command(zoom: int, warped: str, tiles: str) -> str:
    """One zoom's tiles, tried up to TILE_TRIES times."""
    once = (
        f"gdal raster tile --format WEBP --co QUALITY={QUALITY} -r average "
        f"--skip-blank --webviewer none -j {TILE_THREADS} --resume {warped} {tiles} "
        f"--min-zoom {zoom} --max-zoom {zoom}"
    )
    return "{ " + " || ".join([once] * TILE_TRIES) + "; }"


def pack(tiles: Path, out: Path, code: str) -> Path:
    """tiles/z/x/y.webp into an MBTiles file (for pmtiles convert), with the
    bounds of what's there."""
    zooms = sorted(int(z.name) for z in tiles.iterdir() if z.name.isdigit())
    top = zooms[-1]
    xs = [int(x.name) for x in (tiles / str(top)).iterdir()]
    ys = [int(y.stem) for x in (tiles / str(top)).iterdir() for y in x.iterdir()]
    west, _, _, north = tile_bounds(min(xs), min(ys), top)
    _, south, east, _ = tile_bounds(max(xs), max(ys), top)
    writer = MBTiles(
        out,
        f"IGN BD ORTHO, {DEPARTEMENTS[code][0]}",
        "webp",
        zooms[0],
        top,
        SOURCES["fr_ign"].credit,
        (west, south, east, north),
    )
    for path in tiles.rglob("*.webp"):
        z, x = int(path.parent.parent.name), int(path.parent.name)
        writer.put(z, x, int(path.stem), path.read_bytes())
    writer.close()
    return out


def make_tiles(
    images: list[Path], work: Path, maxzoom: int, image: str, code: str
) -> Path:
    """The département's tiles, in work/tiles.mbtiles."""
    # One image per line, as gdalwarp's --optfile reads them (no command too long).
    (work / "images.txt").write_text(
        "".join(f"{p.relative_to(work)}\n" for p in images)
    )
    tiles = work / f"tiles-z{maxzoom}"
    docker.run(
        image, ["sh", "-c", pipeline(maxzoom)], work, env={"GDAL_CACHEMAX": "4096"}
    )
    mbtiles = pack(tiles, work / "tiles.mbtiles", code)
    shutil.rmtree(tiles)
    return mbtiles
