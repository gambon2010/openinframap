"""Fork: the whole of a line or an area the background map only has in pieces, for a
click on one piece or a result picked in the search (docs/plans/archive/whole-features.md):

/background/whole?kind=street&name=...&lon=...&lat=... : what has that name at that
place, as the search groups it (search_place_shape, schema/fork/search-places.sql): a
street in its commune, a river, a lake, a forest, a bridge.
/background/whole?kind=road&ref=...&lon=...&lat=... : a road by its number, a railway by
its line's code or its name (osm_ref_way, scripts/osm_markers.py).

By name and place, not by id: the map's tiles have no ids below zoom 14. Answers a
GeoJSON feature with the line's length (ground_length); 404 when nothing of that name
is there (a road abroad)."""

import json
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.concurrency import run_in_threadpool
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from ... import Request, get_db
from ..search.matching import table_exists
from .ground_length import ground_length

# How far from the place clicked it may be (metres): zoomed out, the tiles' lines are
# simplified, and a click takes a line some pixels away.
REACH_M = 300
# The same in degrees, generously, to rule out most of a name's streets by their extent.
REACH_DEGREES = 0.01

# What a clicked street may be to the search: one named for its bridge is the bridge.
KINDS = {
    "street": ("street", "bridge", "tunnel"),
    "bridge": ("bridge",),
    "tunnel": ("tunnel",),
    "waterway": ("waterway",),
    "water": ("water",),
    "nature": ("nature",),
}
NUMBERED_KINDS = ("road", "railway")

AT = "ST_Transform(ST_SetSRID(ST_MakePoint(:lon, :lat), 4326), 3857)"
AS_GEOJSON = "ST_AsGeoJSON(ST_Transform({shape}, 4326), 6) AS shape"

BY_NAME = f"""
    SELECT {AS_GEOJSON.format(shape="s.shape")}
      FROM search_place_more p JOIN search_place_shape s USING (id)
     WHERE p.kind = ANY(:kinds)
       AND substr(p.name_plain, 1, 20) = substr(lower(unaccent(:name)), 1, 20)
       AND p.name_plain = lower(unaccent(:name))
       AND :lon BETWEEN p.west - :margin AND p.east + :margin
       AND :lat BETWEEN p.south - :margin AND p.north + :margin
       AND ST_DWithin(s.shape, {AT}, oim_units(:reach, {AT}))
     ORDER BY s.shape <-> {AT}
     LIMIT 1
"""

# A motorway's, a national road's or a railway line's number is France's only one: all
# its pieces, wherever they are. Each département has its own D 1, and a line's name may
# be another's: the pieces touching the one clicked.
BY_NUMBER = f"""
    WITH piece AS (
        SELECT geometry,
               CASE WHEN {{unique}} THEN 0
                    ELSE ST_ClusterDBSCAN(geometry, eps := oim_piece_gap() * oim_max_stretch(),
                                          minpoints := 1) OVER () END AS cluster
          FROM osm_ref_way WHERE kind = :kind AND {{same}}
    ), clicked AS (
        SELECT cluster FROM piece
         WHERE ST_DWithin(geometry, {AT}, oim_units(:reach, {AT}))
         ORDER BY geometry <-> {AT} LIMIT 1
    )
    SELECT {AS_GEOJSON.format(shape="ST_Collect(geometry)")}
      FROM piece JOIN clicked USING (cluster)
    HAVING count(*) > 0
"""
SAME_NUMBER = "oim_road_key(ref) = oim_road_key(:ref)"
SAME_NAME = "ref IS NULL AND name = :name"
UNIQUE_ROAD = "oim_road_key(:ref) ~ '^[an][0-9]'"


def number_query(kind: str, ref: str) -> str:
    """The SQL for a road or railway, by its number, else by its name."""
    if not ref:
        return BY_NUMBER.format(same=SAME_NAME, unique="false")
    return BY_NUMBER.format(same=SAME_NUMBER, unique="true" if kind == "railway" else UNIQUE_ROAD)


async def whole_shape(
    database: AsyncConnection, kind: str, name: str, ref: str, at: tuple[float, float]
) -> dict | None:
    """The whole shape (GeoJSON) of what's there under that name or number, if anything."""
    params: dict[str, Any] = {"lon": at[0], "lat": at[1], "reach": REACH_M}
    if kind in NUMBERED_KINDS:
        sql = number_query(kind, ref)
        params |= {"kind": kind} | ({"ref": ref} if ref else {"name": name})
    elif await table_exists(database, "search_place_shape"):
        sql = BY_NAME
        params |= {"kinds": list(KINDS[kind]), "name": name, "margin": REACH_DEGREES}
    else:
        return None  # a database built before the shapes were kept
    row = (await database.execute(text(sql), params)).first()
    return json.loads(row.shape) if row else None


async def whole(request: Request) -> Response:
    asked = request.query_params
    kind, name, ref = asked.get("kind", ""), asked.get("name", ""), asked.get("ref", "")
    try:
        at = float(asked["lon"]), float(asked["lat"])
    except (KeyError, ValueError):
        return JSONResponse({"error": "lon and lat: a place on it"}, status_code=400)
    if kind not in KINDS and kind not in NUMBERED_KINDS or not (name or ref):
        return JSONResponse({"error": "kind, and a name or ref"}, status_code=400)
    shape = await whole_shape(get_db(request), kind, name, ref, at)
    if shape is None:
        return JSONResponse({"error": "Nothing of that name there"}, status_code=404)
    length = await run_in_threadpool(ground_length, shape)
    return JSONResponse({"type": "Feature", "geometry": shape, "properties": {"length_m": length}})


routes = [Route("/background/whole", whole)]
