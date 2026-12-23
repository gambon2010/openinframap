"""Fork: a tower's numbers along the lines it carries (grid/__init__.py,
tower_numbers/), and those lines whole, each as a click on it would follow it
(line.py).

    GET /grid/tower/<osm_id>
    GET /grid/tower/<osm_id>/lines
"""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse, Response

from ... import Request, get_db
from .line import line_alone, trace, traced_line

# A tower is a point of the lines it carries: this close (metres) is on it.
ON_THE_LINE_M = 0.5


def tower_id(request: Request) -> int:
    try:
        return int(request.path_params["osm_id"])
    except ValueError:
        raise HTTPException(400, "Invalid tower id")


async def tower(request: Request) -> Response:
    """A tower's number on each line it carries (tower_numbers/), highest voltage
    first: [{number, total, voltage_kv, name, start, end}].

        GET /grid/tower/<osm_id>
    """
    database = get_db(request)
    osm_id = tower_id(request)
    if not await has_numbers(database):
        return JSONResponse({"lines": []})
    rows = await database.execute(
        text(
            """SELECT n.number, n.total, n.voltage / 1000 AS voltage_kv, l.name,
                      l.start_name AS start, l.end_name AS end
                 FROM tower_number AS n JOIN tower_line AS l USING (line_id)
                WHERE n.osm_id = :osm_id
                ORDER BY n.voltage DESC"""
        ),
        {"osm_id": osm_id},
    )
    return JSONResponse({"lines": [dict(r._mapping) for r in rows]})


async def tower_lines(request: Request) -> Response:
    """The number the map writes by a tower, and the lines it carries, each whole, from
    station to station: {number, lines: [{ways: the OpenStreetMap ways it's made of,
    geometry}]}.

        GET /grid/tower/<osm_id>/lines
    """
    database = get_db(request)
    osm_id = tower_id(request)
    lines: list[dict] = []
    followed: set[int] = set()
    for way in await ways_carried(database, osm_id):
        # Two ways meeting at the tower are often the same line.
        if way in followed:
            continue
        found = await whole_line(database, way)
        followed.update(found["ways"])
        lines.append(found)
    return JSONResponse({"number": await written_number(database, osm_id), "lines": lines})


async def written_number(database: AsyncConnection, osm_id: int) -> str | None:
    """What the map writes by a tower (Tegola's tower_number layer), if anything."""
    if not await has_numbers(database):
        return None
    rows = await database.execute(
        text(
            """SELECT coalesce(text, number) FROM tower_number
                WHERE osm_id = :osm_id ORDER BY label DESC, voltage DESC LIMIT 1"""
        ),
        {"osm_id": osm_id},
    )
    return rows.scalar()


async def has_numbers(database: AsyncConnection) -> bool:
    """False for a database built before towers were numbered."""
    return (await database.execute(text("SELECT to_regclass('tower_number') IS NOT NULL"))).scalar()


async def ways_carried(database: AsyncConnection, osm_id: int) -> list[int]:
    """The power lines passing by a tower (not a substation's own busbars and bays)."""
    rows = await database.execute(
        text(
            """SELECT DISTINCT l.osm_id
                 FROM osm_power_tower AS t
                 JOIN osm_power_line AS l ON ST_DWithin(l.geometry, t.geometry, :near)
                WHERE t.osm_id = :osm_id AND coalesce(l.line, '') NOT IN ('busbar', 'bay')
                ORDER BY l.osm_id"""
        ),
        {"osm_id": osm_id, "near": ON_THE_LINE_M},
    )
    return [row[0] for row in rows]


async def whole_line(database: AsyncConnection, way: int) -> dict:
    """The line a way is part of: its ways and shape (the way alone, outside the network)."""
    traced = await trace(database, way)
    if traced is None:
        return {"ways": [way], "geometry": (await line_alone(database, way))["geometry"]}
    index, found = traced
    ways = sorted({way, *found.ways(index)})
    return {"ways": ways, "geometry": (await traced_line(database, index, found))["geometry"]}
