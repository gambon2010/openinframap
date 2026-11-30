"""Fork: /extra/lines/{z}/{x}/{y}.mvt, Agence ORE's lines and gas pipes (layers
extra_power_line, extra_pipeline: the extra data's, apart from OpenStreetMap), from
data/map/offline-maps/fr-agence-ore.pmtiles (scripts/extradata/agence_ore_tiles.py:
too many for the database and the tile server, 19 million in France). Zooms 10 to
14; answered like the background map's tiles (tile_answers.py)."""

from __future__ import annotations

import mapbox_vector_tile  # type: ignore[import-untyped]
from shapely import line_merge, unary_union
from shapely.geometry import box, mapping, shape
from shapely.geometry.base import BaseGeometry
from starlette.requests import Request
from starlette.responses import Response
from starlette.routing import Route

from .background import MEDIA_TYPE, unzipped
from .background.buildings import EXTENT, tile_of, to_degrees
from .background.mvt import keep
from .paths import AGENCE_ORE_TILES, OFFLINE_MAPS_DIR
from .pmtiles_files import ArchiveFolder
from .tile_answers import tile_response

# The zoom whose tiles hold every line at their best detail (agence_ore_tiles.py).
LINES_ZOOM = 14
# The tiles a copied line is gathered from, at most (a line of a few kilometres).
MOST_TILES = 50
# The tile layers here, as map_data.py copies them.
LINES_LAYERS = {"extra_power_line", "extra_pipeline"}

LINES_FILES = ArchiveFolder(OFFLINE_MAPS_DIR, lambda p: p.name == AGENCE_ORE_TILES.name)


def lines_tile_data(z: int, x: int, y: int) -> bytes | None:
    found = LINES_FILES.first_tile(z, x, y)
    return found[0] if found else None


async def lines_tile(request: Request) -> Response:
    return await tile_response(request, LINES_FILES.version, lines_tile_data, MEDIA_TYPE)


routes = [Route("/extra/lines/{z}/{x}/{y}.mvt", lines_tile)]


def whole_line(layer: str, feature_id: int, lon: float, lat: float) -> dict | None:
    """A line's whole shape (GeoJSON, degrees), to copy it: its pieces in the zoom 14
    tiles, from the tile at a point of it to each neighbour a piece reaches the edge
    of (at most MOST_TILES), cut back to their tiles and joined. None if it isn't
    there."""
    todo = [tile_of(lon, lat, LINES_ZOOM)]
    seen: set[tuple[int, int]] = set()
    parts: list[BaseGeometry] = []
    while todo and len(seen) < MOST_TILES:
        tile = todo.pop()
        if tile in seen:
            continue
        seen.add(tile)
        for piece in pieces_in(layer, feature_id, *tile):
            parts.append(to_degrees(piece, *tile, zoom=LINES_ZOOM))
            todo += neighbours_reached(piece, *tile)
    if not parts:
        return None
    return mapping(line_merge(unary_union(parts)))


def pieces_in(layer: str, feature_id: int, x: int, y: int) -> list[BaseGeometry]:
    """A feature's pieces in one zoom 14 tile, cut back to it (tile coordinates)."""
    data = lines_tile_data(LINES_ZOOM, x, y)
    if not data:
        return []
    decoded = mapbox_vector_tile.decode(keep(unzipped(data), {layer}), default_options={"y_coord_down": True})
    inside = box(0, 0, EXTENT, EXTENT)
    found = []
    for feature in decoded.get(layer, {}).get("features", []):
        if feature.get("id") != feature_id:
            continue
        piece = shape(feature["geometry"]).intersection(inside)
        if not piece.is_empty:
            found.append(piece)
    return found


def neighbours_reached(piece: BaseGeometry, x: int, y: int) -> list[tuple[int, int]]:
    """The tiles next to this one that a piece reaches the edge of."""
    west, north, east, south = piece.bounds
    reached = []
    for dx, dy, touches in (
        (-1, 0, west <= 0),
        (1, 0, east >= EXTENT),
        (0, -1, north <= 0),
        (0, 1, south >= EXTENT),
    ):
        if touches:
            reached.append((x + dx, y + dy))
    return reached
