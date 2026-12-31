"""Fork: what the database knows of a place the map draws, beyond its tile, for its card
(the frontend's services/place-facts.ts).

    /extra/place/{kind}/{id}    a site by its kind and osm_id, a plant by upstream's layer
        ("power_plant"), a depot by its id: the tanks and silos inside it, counted
        (schema/fork/site-plants.sql); the register's entries about it
        (site-records.sql); for a tank that doesn't say what it holds, the nearest
        classified site, within REACH; what the official lists say of a site
        (official_facts.py: one without an OpenStreetMap number as "own/its own number").
"""

from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from .. import Request, get_db, path_param
from .kept_answers import kept_a_moment
from .official_facts import official_facts

# How far (metres) the classified site a tank may belong to is looked for.
REACH = 150

VESSELS = """
    SELECT what, content, count(*) AS count
      FROM site_plant_piece
     WHERE layer = :kind AND plant_id = :id AND NOT is_the_plant
     GROUP BY what, content
     ORDER BY what DESC, content IS NULL, count(*) DESC, content
"""
INSTALLATIONS = """
    SELECT f.name, f.details
      FROM site_record r
      JOIN extra.facility f ON f.source = r.source AND f.details->>'aiot' = r.record
     WHERE r.place_kind = :kind AND r.place_id = :id AND f.kind = 'icpe'
     ORDER BY f.name, r.record
"""
# The distance in degrees finds the candidates by the index, the real one sorts them.
NEARBY = """
    SELECT f.name, f.details,
           round(ST_Distance(ST_Transform(tank.geometry, 4326)::geography,
                             ST_Transform(f.geometry, 4326)::geography)) AS metres
      FROM site_feature tank
      JOIN extra.facility f ON f.kind = 'icpe'
       AND ST_DWithin(f.geometry, tank.geometry, oim_units(:reach, tank.geometry))
     WHERE tank.kind = 'tank_unknown' AND tank.osm_id = :id
     ORDER BY metres LIMIT 1
"""


@kept_a_moment
async def place(request: Request) -> Response:
    """A place's facts (the module's docstring)."""
    database = get_db(request)
    asked = {"kind": request.path_params["kind"], "id": path_param(request, "id", int)}
    vessels = await database.execute(text(VESSELS), asked)
    entries = await database.execute(text(INSTALLATIONS), asked)
    return JSONResponse(
        {
            "vessels": [dict(row._mapping) for row in vessels],
            "installations": [installation(row.name, row.details) for row in entries],
            "nearby": await nearby(database, asked) if asked["kind"] == "tank_unknown" else None,
            "official": await official_facts(database, asked["kind"], asked["id"]),
        }
    )


async def nearby(database: AsyncConnection, asked: dict) -> dict | None:
    """The classified site a tank may belong to."""
    row = (await database.execute(text(NEARBY), {"id": asked["id"], "reach": REACH})).first()
    return {**installation(row.name, row.details), "metres": int(row.metres)} if row else None


def installation(name: str | None, details: dict) -> dict:
    """An entry as its dot's tile has it (tegola/layers.fork.yml, extra_facility)."""
    return {**details, "name": name, "activities": "; ".join(details.get("activities") or [])}


routes = [Route("/extra/place/{kind}/{id:str}", place)]
