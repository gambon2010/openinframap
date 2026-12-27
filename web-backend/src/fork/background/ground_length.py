"""Fork: how long a street, a road or a railway is on the ground: a dual carriageway's
two sides or a station's ten tracks are drawn as as many lines, but it's as long as one
of them. Each stretch counts for its share of the lines running there."""

import numpy as np
import shapely
from shapely.geometry import shape as from_geojson

METRES_PER_DEGREE = 111_320
# How far apart a road's two carriageways or a railway's tracks may be (metres).
SIDE_BY_SIDE = 40
# A line is counted in steps of this (metres).
STEP = 20


def in_metres(lines: np.ndarray) -> np.ndarray:
    """Degrees to metres from the lines' middle, each point by its own latitude: right
    between places near one another, all across France."""

    def metres(points: np.ndarray) -> np.ndarray:
        lon, lat = points[:, 0] - points[:, 0].mean(), points[:, 1]
        return np.column_stack([lon * METRES_PER_DEGREE * np.cos(np.radians(lat)), lat * METRES_PER_DEGREE])

    return shapely.transform(lines, metres)


def lines_of(geometry: shapely.Geometry) -> np.ndarray:
    """Its lines, each as long as it runs on without a fork (areas left out)."""
    parts = shapely.get_parts(shapely.get_parts(geometry))
    lines = parts[shapely.get_type_id(parts) == shapely.GeometryType.LINESTRING]
    return shapely.get_parts(shapely.line_merge(shapely.union_all(lines)))


def ground_length(geojson: dict) -> float:
    """Metres along it, what runs side by side counted once; 0 for an area."""
    lines = lines_of(from_geojson(geojson))
    if not len(lines):
        return 0.0
    lengths = np.array([ground_metres(line) for line in lines])
    steps = np.maximum(1, np.ceil(lengths / STEP)).astype(int)
    owner = np.repeat(np.arange(len(lines)), steps)
    middles = np.concatenate([(np.arange(count) + 0.5) / count for count in steps])
    flat = in_metres(lines)
    points = shapely.line_interpolate_point(flat[owner], middles, normalized=True)
    near = shapely.STRtree(flat).query(points, predicate="dwithin", distance=SIDE_BY_SIDE)[0]
    # At least itself: its own line passes through it.
    side_by_side = np.maximum(1, np.bincount(near, minlength=len(points)))
    return float(np.sum((lengths / steps)[owner] / side_by_side))


def ground_metres(line: shapely.Geometry) -> float:
    """A line's own length on the ground."""
    points = shapely.get_coordinates(line)
    lon, lat = points[:, 0], points[:, 1]
    middle = np.radians((lat[1:] + lat[:-1]) / 2)
    return float(METRES_PER_DEGREE * np.hypot(np.diff(lon) * np.cos(middle), np.diff(lat)).sum())
