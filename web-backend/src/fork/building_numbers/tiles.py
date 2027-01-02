"""Fork: building numbers (building_numbers/__init__.py) as the background map holds
them: its zoom 15 tiles' `building_numbers` layer, one point inside each building with
its area's prefix and its number, or `sliver` (made with the map: tools/basemap,
BuildingNumbers.java). Read here for a building's card and for the search."""

from __future__ import annotations

from dataclasses import dataclass

import mapbox_vector_tile  # type: ignore[import-untyped]
from shapely.geometry import Point, shape

from ..pmtiles_files import unzipped
from ..background import ARCHIVES
from ..background.buildings import FULL_ZOOM, outline, tiles_over, to_degrees
from ..background.mvt import keep

NUMBERS_LAYER = "building_numbers"


@dataclass(frozen=True)
class Numbered:
    """A numbered building: its id (the buildings layer's), label's prefix, number,
    and the point inside it (lon, lat)."""

    building: int
    prefix: str
    number: int
    point: tuple[float, float]

    @property
    def label(self) -> str:
        """ "STR-NEU-12": the area's prefix and the building's number."""
        return f"{self.prefix}-{self.number}"


def number_of(building: int, lon: float, lat: float) -> Numbered | None:
    """A building's number, from the tiles its outline covers (`lon`, `lat`: a point
    of it); None for a sliver, or a map made without numbers."""
    whole = outline(building, lon, lat)
    # Its point may be in another tile than the one clicked (a large building).
    bounds = Point(lon, lat).bounds if whole is None else shape(whole).bounds
    for x, y in tiles_over(bounds):
        for numbered in tile_numbers(x, y):
            if numbered.building == building:
                return numbered
    return None


def building_numbered(prefix: str, number: int, bounds: tuple[float, float, float, float]) -> Numbered | None:
    """The building with that number in the area of that prefix (its box: west,
    south, east, north), None if there's none."""
    for x, y in tiles_over(bounds):
        for numbered in tile_numbers(x, y):
            if numbered.prefix == prefix and numbered.number == number:
                return numbered
    return None


def tile_numbers(x: int, y: int) -> list[Numbered]:
    """The numbered buildings of one zoom 15 tile (slivers left out)."""
    found = ARCHIVES.tile(FULL_ZOOM, x, y)
    if not found:
        return []
    numbers_only = keep(unzipped(found[0]), {NUMBERS_LAYER})
    layer = mapbox_vector_tile.decode(numbers_only, default_options={"y_coord_down": True}).get(
        NUMBERS_LAYER, {}
    )
    return [
        numbered(feature, x, y) for feature in layer.get("features", []) if "number" in feature["properties"]
    ]


def numbered(feature: dict, x: int, y: int) -> Numbered:
    """A tile's number point as a Numbered."""
    lon, lat = to_degrees(Point(feature["geometry"]["coordinates"]), x, y).coords[0]
    properties = feature["properties"]
    return Numbered(int(feature["id"]), str(properties["prefix"]), int(properties["number"]), (lon, lat))
