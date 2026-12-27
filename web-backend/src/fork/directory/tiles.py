"""Fork: a directory search on the map: a vector tile of what's found there (layer
`found`). Zoomed out, the results of a square 64 pixels wide are one point at their
middle with their count; a square with a single place, and every place from PLACES_ZOOM,
is a point where it is."""

import mapbox_vector_tile  # type: ignore[import-untyped]
import numpy as np

from .found import Found
from .places import CODE_ZOOM, positions, tile_codes
from .query import CLOSED, ROUGH

LAYER = "found"
EXTENT = 4096
# Each place on its own from here (the map uses these tiles closer in too).
PLACES_ZOOM = 15
# A tile's squares: 8 across, 64 pixels each on the screen.
SQUARES_ZOOM = 3


def tile(found: Found, z: int, x: int, y: int) -> bytes | None:
    """The tile's points; None when nothing is there."""
    if z > PLACES_ZOOM:
        return None
    first, after = tile_codes(z, x, y)
    start, end = np.searchsorted(found.codes, [first, after])
    if start == end:
        return None
    features = [
        {"geometry": f"POINT({px} {py})", "properties": properties}
        for px, py, properties in points(found, slice(start, end), z)
    ]
    return mapbox_vector_tile.encode(
        {"name": LAYER, "features": features}, default_options={"extents": EXTENT, "y_coord_down": True}
    )


def points(found: Found, part: slice, z: int):
    """Each group's place in the tile and what the map needs to know of it."""
    codes = found.codes[part]
    grouped = codes if z == PLACES_ZOOM else codes >> (2 * (CODE_ZOOM - z - SQUARES_ZOOM))
    starts = np.flatnonzero(np.diff(grouped, prepend=-1))
    counts = np.diff(starts, append=len(codes))
    # Sorted: a group's first and last places are the same when all are.
    one_place = codes[starts] == codes[starts + counts - 1]
    across, down = (in_tile(at, starts, counts, z) for at in positions(codes))
    flags = np.bitwise_and.reduceat(found.flags[part], starts)
    for i, start in enumerate(starts):
        properties: dict[str, int | bool | str] = {"count": int(counts[i])}
        if one_place[i]:
            properties |= {"rough": bool(flags[i] & ROUGH), "closed": bool(flags[i] & CLOSED)}
            # What's there: one result, or the place's code to ask for its list. As text:
            # JavaScript's numbers can't hold 64 bits exactly.
            if counts[i] == 1:
                properties["id"] = str(found.ids[part][start])
            else:
                properties["place"] = str(codes[start])
        yield int(across[i]), int(down[i]), properties


def in_tile(at: np.ndarray, starts: np.ndarray, counts: np.ndarray, z: int) -> np.ndarray:
    """The groups' middles along one side of the tile, in its units."""
    size = 2 ** (CODE_ZOOM - z)
    middles = np.add.reduceat((at % size).astype(np.float64), starts) / counts
    return np.minimum(middles * EXTENT / size, EXTENT - 1).astype(np.int64)
