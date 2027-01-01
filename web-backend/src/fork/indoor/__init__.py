"""Fork: buildings' interiors (docs/plans/archive/indoor-maps.md). The data: osm_indoor
(scripts/indoor.py) and indoor_building (link.py, `python -m src.fork.indoor`); the
map draws the floor plans from Tegola's indoor map (tegola/layers.fork.yml).

    /indoor/building/{id}?lon=&lat=     a building's (or an underground place's,
        negative id) floors, when it has a floor plan ({"levels": [-1, 0, 1]}), and
        what's inside ("inside": each with its name, what it is, its floors or null,
        where, its card's details: poi_card.py): the interiors' named points with a floor,
        and the points of interest (osm_object) inside the building's outline (lon, lat: a
        point in it), each once; the fittings left out (schema/fork/poi.sql: oim_poi_left_out, as the search).
    /indoor/building/{id}/plan           its floor plan as the map draws it: its floors
        ("levels") and its areas and lines ("pieces", GeoJSON, with the fields Tegola's
        indoor map serves), for My layers' copy of the building to keep.
"""

from __future__ import annotations

import json
from collections.abc import Mapping

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.concurrency import run_in_threadpool
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from ... import Request, get_db
from ..background.buildings import outline
from ..poi_card import CARD_COLUMNS, poi_card

# The interiors' pieces listed: what stands inside, and named rooms and open areas (a
# station's shops are often rooms: Relay, Paul); worth_listing keeps what's worth it.
LISTED = ("poi", "room", "area", "elevator", "escalator")

# What a piece is: a lift or an escalator as such, else its kind of place
# (poi.sql), else "poi" (a room named "Hall 4").
WHAT = "CASE WHEN kind IN ('elevator', 'escalator') THEN kind ELSE coalesce(oim_poi_what(tags), 'poi') END"
CARD = ", ".join(f"card.{column}" for column in CARD_COLUMNS)
INSIDE = f"""
    SELECT listed.osm_id, listed.name, listed.what, levels, level_given,
           ST_X(p) AS lon, ST_Y(p) AS lat, {CARD}
      FROM (SELECT *, {WHAT} AS what, ST_Transform(ST_PointOnSurface(geometry), 4326) AS p
              FROM osm_indoor WHERE building_id = :id AND kind = ANY(:listed) AND name <> '') AS listed
           LEFT JOIN search_poi card USING (osm_id)
     WHERE NOT oim_poi_left_out(listed.what)
     ORDER BY level_low, listed.name
"""
# A building's floor plan: the pieces Tegola's indoor map draws (areas and lines, not
# points), with its fields (tegola/layers.fork.yml: indoor_area, indoor_line).
PLAN = """
    SELECT coalesce(json_agg(json_build_object(
               'type', 'Feature',
               'properties', json_build_object('kind', kind, 'name', name, 'ref', ref,
                   'levels', levels, 'level_low', level_low, 'level_high', level_high),
               'geometry', ST_AsGeoJSON(ST_Transform(geometry, 4326), 7)::json)), '[]')
      FROM osm_indoor
     WHERE building_id = :id
       AND ST_Dimension(geometry) > 0
"""

# The points of interest inside an outline (GeoJSON, degrees).
POIS_IN = f"""
    SELECT found.osm_id, found.name, found.what, ST_X(p) AS lon, ST_Y(p) AS lat, {CARD}
      FROM (SELECT o.osm_id, o.name, coalesce(oim_poi_what(o.tags), 'poi') AS what,
                   ST_Transform(o.point, 4326) AS p
              FROM osm_object o,
                   (SELECT ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(:outline), 4326), 3857) AS g) AS b
             WHERE 'poi' = ANY(o."is") AND o.point && b.g AND ST_Intersects(o.point, b.g)) AS found
           LEFT JOIN search_poi card USING (osm_id)
     WHERE NOT oim_poi_left_out(found.what)
     ORDER BY found.name
"""


async def building_inside(request: Request) -> Response:
    try:
        building = int(request.path_params["id"])
        at = (float(request.query_params["lon"]), float(request.query_params["lat"]))
    except (KeyError, ValueError):
        return JSONResponse({"error": "a building id, lon and lat"}, status_code=400)
    database = get_db(request)
    if not await database.scalar(text("SELECT to_regclass('indoor_building') IS NOT NULL")):
        return JSONResponse({"levels": [], "inside": []})
    levels = await database.scalar(
        text("SELECT levels FROM indoor_building WHERE building_id = :id"), {"id": building}
    )
    with_floor = await interior_points(database, building)
    # An underground place has no building on the map, so no outline to look in.
    inside_outline = await points_inside(database, building, at) if building > 0 else []
    listed = {item.pop("osm_id") for item in with_floor}
    others = [item for item in inside_outline if item.pop("osm_id") not in listed]
    inside = with_floor + others
    return JSONResponse({"levels": [level_number(level) for level in levels or []], "inside": inside})


async def interior_points(database: AsyncConnection, building: int) -> list[dict]:
    """The interiors' named points in a building: shops, rooms, lifts, with their floors."""
    rows = await database.execute(text(INSIDE), {"id": building, "listed": list(LISTED)})
    return [inside_item(row, row["levels"] if row["level_given"] else None) for row in rows.mappings()]


async def points_inside(database: AsyncConnection, building: int, at: tuple[float, float]) -> list[dict]:
    """The points of interest inside the building's outline (from the background map's
    tiles), no floor known."""
    whole = await run_in_threadpool(outline, building, *at)
    if whole is None:
        return []
    rows = await database.execute(text(POIS_IN), {"outline": json.dumps(whole)})
    return [inside_item(row, None) for row in rows.mappings()]


def inside_item(row: Mapping, levels: str | None) -> dict:
    return {
        "osm_id": row["osm_id"],
        "name": row["name"],
        "what": row["what"],
        "levels": levels,
        "at": [row["lon"], row["lat"]],
        "details": poi_card(row),
    }


def level_number(level: float) -> float | int:
    """A floor as it's written: 1, not 1.0 (0.5 stays)."""
    return int(level) if float(level).is_integer() else float(level)


async def building_plan(request: Request) -> Response:
    try:
        building = int(request.path_params["id"])
    except ValueError:
        return JSONResponse({"error": "a building id"}, status_code=400)
    database = get_db(request)
    if not await database.scalar(text("SELECT to_regclass('indoor_building') IS NOT NULL")):
        return JSONResponse({"levels": [], "pieces": {"type": "FeatureCollection", "features": []}})
    levels = await database.scalar(
        text("SELECT levels FROM indoor_building WHERE building_id = :id"), {"id": building}
    )
    pieces = await database.scalar(text(PLAN), {"id": building})
    return JSONResponse(
        {
            "levels": [level_number(level) for level in levels or []],
            "pieces": {"type": "FeatureCollection", "features": pieces},
        }
    )


routes = [
    Route("/indoor/building/{id}", building_inside),
    Route("/indoor/building/{id}/plan", building_plan),
]
