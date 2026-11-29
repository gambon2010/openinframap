"""Fork: building numbers ("STR-NEU-12": the 12th building of Neudorf, in Strasbourg;
"WIS-47" in a commune with no neighbourhoods), made with the background map at build
(tools/basemap, BuildingNumbers.java: per neighbourhood where INSEE splits a commune,
else per commune, as a gridded reference graphic numbers them) and read from its
tiles (tiles.py): the map draws them straight from the tiles; here, for a building's
card and its copy.

    /background/building-names?lon=&lat=&id=      one building's number and its own
        name from OpenStreetMap ("number", "name", each null when it has none).
"""

from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.concurrency import run_in_threadpool
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from ... import Request, get_db
from .tiles import number_of


async def building_names(request: Request) -> Response:
    """A building's number and its own name, each null when it has none."""
    try:
        lon, lat = float(request.query_params["lon"]), float(request.query_params["lat"])
        building = int(request.query_params["id"])
    except (KeyError, ValueError):
        return JSONResponse({"error": "lon, lat and id"}, status_code=400)
    numbered = await run_in_threadpool(number_of, building, lon, lat)
    name = await osm_name(get_db(request), building)
    return JSONResponse({"number": numbered.label if numbered else None, "name": name})


async def osm_name(database: AsyncConnection, building: int) -> str | None:
    """The name OpenStreetMap gives a building (osm_building_name, filled at build by
    scripts/building_names.py; a database exported before it has none)."""
    if not await database.scalar(text("SELECT to_regclass('osm_building_name') IS NOT NULL")):
        return None
    found = await database.scalar(
        text("SELECT name FROM osm_building_name WHERE building_id = :id"), {"id": building}
    )
    return str(found) if found else None


routes = [Route("/background/building-names", building_names)]
