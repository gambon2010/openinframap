"""Fork: an area cut out of a day's Sentinel-2 images, on the web map's grid. Only that
part of each file is read (they're cloud-optimised GeoTIFFs): some MB of several hundred."""

from __future__ import annotations

from collections.abc import Sequence

import numpy as np
import numpy.typing as npt
import rasterio  # type: ignore[import-untyped]
from rasterio.enums import Resampling  # type: ignore[import-untyped]
from rasterio.transform import from_bounds  # type: ignore[import-untyped]
from rasterio.vrt import WarpedVRT  # type: ignore[import-untyped]

from .catalogue import USER_AGENT
from .squares import Area

Pixels = npt.NDArray[np.uint8]  # bands, rows, columns; 0: nothing there

COLOURS = [1, 2, 3]
MASK = [1]
READING = {
    "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR",
    "CPL_VSIL_CURL_ALLOWED_EXTENSIONS": ".tif",
    "GDAL_HTTP_USERAGENT": USER_AGENT,
    "GDAL_HTTP_TIMEOUT": "60",
    "GDAL_HTTP_CONNECTTIMEOUT": "15",
    "GDAL_HTTP_MAX_RETRY": "3",
    "GDAL_HTTP_RETRY_DELAY": "2",
    "GDAL_HTTP_MERGE_CONSECUTIVE_RANGES": "YES",
}


def picture_of(files: Sequence[str], area: Area, pixels: int) -> Pixels:
    """The area's picture from a day's files, `pixels` wide."""
    return merged(files, area, pixels, COLOURS, Resampling.bilinear)


def mask_of(files: Sequence[str], area: Area, pixels: int) -> Pixels:
    return merged(files, area, pixels, MASK, Resampling.nearest)[0]


def merged(files: Sequence[str], area: Area, pixels: int, bands: list[int], resampling: Resampling) -> Pixels:
    """Each file where the ones before have nothing; none read once all is filled."""
    whole = np.zeros((len(bands), pixels, pixels), dtype=np.uint8)
    with rasterio.Env(**READING):
        for file in files:
            empty = ~whole.any(axis=0)
            if not empty.any():
                break
            piece = read(file, area, pixels, bands, resampling)
            whole[:, empty] = piece[:, empty]
    return whole


def read(file: str, area: Area, pixels: int, bands: list[int], resampling: Resampling) -> Pixels:
    west, south, east, north = area.mercator
    with (
        rasterio.open(file, **smaller_copy(file, (east - west) / pixels)) as image,
        WarpedVRT(
            image,
            crs="EPSG:3857",
            transform=from_bounds(west, south, east, north, pixels, pixels),
            width=pixels,
            height=pixels,
            resampling=resampling,
            src_nodata=0,
            nodata=0,
        ) as on_the_grid,
    ):
        found: Pixels = on_the_grid.read(bands)
        return found


def smaller_copy(file: str, metres_per_pixel: float) -> dict[str, int]:
    """The coarsest copy inside the file that's fine enough (warping reads the full one
    otherwise, for a small picture too)."""
    with rasterio.open(file) as image:
        own = image.res[0]
        fine_enough = [factor for factor in image.overviews(1) if own * factor <= metres_per_pixel]
    return {"overview_level": len(fine_enough) - 1} if fine_enough else {}
