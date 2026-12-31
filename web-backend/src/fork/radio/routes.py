"""Fork: the calls of radio (listed in __init__.py)."""

from __future__ import annotations

import hashlib
from collections.abc import Mapping
from dataclasses import asdict, dataclass
from enum import Enum
from functools import partial

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from ... import Request, get_db
from ..terrain import elevations, files, obstacles
from ..terrain.bare_ground import bare_ground_outline
from . import clutter
from .clutter import Progress
from .computations import Computation, Computations
from .directions import Surroundings
from .formula import HIGHEST_MHZ, LOWEST_MHZ, Radio
from .link import Link, TooFar, link_to
from .picture import REFLECTED, STEPS, Picture, picture_of, step_at
from .reach import Station, reach_of

# What each figure may be; outside, the question is refused.
LIMITS = {
    "lon": (-180.0, 180.0),
    "lat": (-80.0, 80.0),
    "frequency": (LOWEST_MHZ, HIGHEST_MHZ),  # MHz
    "power": (0.001, 100_000.0),  # W
    "gain": (-20.0, 40.0),  # dBi
    "weakest": (-150.0, -40.0),  # dBm
    "antenna": (1.0, 500.0),  # metres above the ground
    "listener": (1.0, 500.0),
}
ASSUMED_LIMITS = (0.0, 100.0)  # metres
# A question's answer never changes: its key holds the map files' versions too.
KEPT_BY_BROWSER = {"Cache-Control": "private, max-age=31536000, immutable"}

# The building a reflection comes from is named by a landmark this near its walls (metres).
NAMED_WITHIN = 150


@dataclass(frozen=True)
class Answer:
    picture: Picture
    cut_short: bool


class Reason(Enum):
    """Why there's no answer between two points."""

    NO_TERRAIN = "no_terrain"
    TOO_FAR = "too_far"


reaches = Computations[Answer]()
links = Computations[Link | Reason]()


def number(params: Mapping[str, str], name: str, limits: tuple[float, float]) -> float:
    try:
        value = float(params[name])
    except (KeyError, ValueError) as error:
        raise HTTPException(400, f"{name}: a number") from error
    lowest, highest = limits
    if not lowest <= value <= highest:
        raise HTTPException(400, f"{name}: between {lowest:g} and {highest:g}")
    return value


def asked_station(params: Mapping[str, str]) -> Station:
    asked = {name: number(params, name, limits) for name, limits in LIMITS.items()}
    radio = Radio(asked["lon"], asked["lat"], asked["frequency"], asked["antenna"], asked["listener"])
    return Station(radio, asked["power"], asked["gain"], asked["weakest"])


def asked_heights(params: Mapping[str, str]) -> obstacles.Heights | None:
    """The heights to take for trees and buildings without one; None: neither counted."""
    if "trees" not in params and "buildings" not in params:
        return None
    return obstacles.Heights(
        trees=number(params, "trees", ASSUMED_LIMITS), buildings=number(params, "buildings", ASSUMED_LIMITS)
    )


def key_of(*question: object) -> str:
    asked = repr((*question, files.TERRAIN_FILES.version(), clutter.version()))
    return hashlib.sha256(asked.encode()).hexdigest()[:32]


async def reach(request: Request) -> Response:
    """{"progress": 0 to 1} while it's computed, then {"picture": its address, "bounds":
    [west, south, east, north], "steps": [{"name", "from_db", "colour", "km2"}...], the
    weakest first, "reflected_km2" (hatched: heard only by way of a tall building),
    "cut_short": heard where the terrain files end, maybe further}."""
    station, heights = asked_station(request.query_params), asked_heights(request.query_params)
    await check_terrain(station.radio.longitude, station.radio.latitude)
    outline = await bare_ground_outline(get_db(request))
    # Without buildings, no walls to send anything on.
    reflected = heights is not None and request.query_params.get("reflections") == "1"
    key = await run_in_threadpool(key_of, station, heights, reflected)
    asked = reaches.ask(key, partial(answer, station, Surroundings(heights, outline), reflected))
    found = result_of(asked, reaches, key)
    if found is None:
        return JSONResponse({"progress": round(asked.progress, 3)})
    return JSONResponse(described(key, found))


async def check_terrain(longitude: float, latitude: float) -> None:
    if await run_in_threadpool(elevations.elevation, longitude, latitude) is None:
        raise HTTPException(404, "No terrain there")


def result_of[T](asked: Computation[T], among: Computations[T], key: str) -> T | None:
    """The answer once it's there."""
    if asked.failed:
        among.forget(key)
        raise HTTPException(500, "It couldn't be computed")
    return asked.result


def answer(station: Station, surroundings: Surroundings, reflected: bool, progress: Progress) -> Answer:
    found = reach_of(station, surroundings, reflected, progress)
    return Answer(picture_of(found), found.cut_short)


def described(key: str, found: Answer) -> dict:
    return {
        "picture": f"/radio/reach/{key}.png",
        "bounds": found.picture.bounds,
        "steps": [
            {
                "name": step.name,
                "from_db": step.from_db,
                "colour": "#{:02x}{:02x}{:02x}".format(*step.colour),
                "km2": found.picture.km2[step.name],
            }
            for step in STEPS
        ],
        "reflected_km2": found.picture.km2[REFLECTED],
        "cut_short": found.cut_short,
    }


async def reach_picture(request: Request) -> Response:
    found = reaches.kept(request.path_params["key"])
    if found is None:
        raise HTTPException(404, "Not computed, or too long ago")
    return Response(found.picture.png, media_type="image/png", headers=KEPT_BY_BROWSER)


async def reflected_at(request: Request) -> Response:
    """{"from": [longitude, latitude] or null, "name"}: the building by way of which a radio
    is heard at ?lon=&lat=; null where it's heard straight, or not at all."""
    found = reaches.kept(request.path_params["key"])
    if found is None:
        raise HTTPException(404, "Not computed, or too long ago")
    here = [number(request.query_params, name, LIMITS[name]) for name in ("lon", "lat")]
    wall = await run_in_threadpool(found.picture.wall_heard_at, *here)
    name = await landmark_near(get_db(request), *wall) if wall else None
    return JSONResponse({"from": wall, "name": name})


async def landmark_near(database: AsyncConnection, longitude: float, latitude: float) -> str | None:
    """The nearest landmark's name (its distance in web Mercator's metres, longer than the
    ground's: brought back by the latitude)."""
    row = (
        await database.execute(
            text(
                """WITH here AS (
                       SELECT ST_Transform(ST_SetSRID(ST_MakePoint(:lon, :lat), 4326), 3857) AS place)
                   SELECT name FROM landmark, here
                    WHERE name IS NOT NULL
                      AND ST_DWithin(geometry, place, :metres / cos(radians(:lat)))
                    ORDER BY geometry <-> place LIMIT 1"""
            ),
            {"lon": longitude, "lat": latitude, "metres": NAMED_WITHIN},
        )
    ).first()
    return row.name if row else None


async def link(request: Request) -> Response:
    """The signal at ?to_lon=&to_lat= of the radio asked for as in `reach`: {"progress"} while
    it's computed, then {"signal_dbm", "margin_db", "clear_margin_db",
    "step": a reach's, null when it isn't heard} or {"reason"}."""
    params = request.query_params
    station, heights = asked_station(params), asked_heights(params)
    to = number(params, "to_lon", LIMITS["lon"]), number(params, "to_lat", LIMITS["lat"])
    outline = await bare_ground_outline(get_db(request))
    key = await run_in_threadpool(key_of, station, heights, to)
    asked = links.ask(key, partial(linked, station, to, Surroundings(heights, outline)))
    found = result_of(asked, links, key)
    if found is None:
        return JSONResponse({"progress": round(asked.progress, 3)})
    if isinstance(found, Reason):
        return JSONResponse({"reason": found.value})
    figures = {name: round(value, 1) for name, value in asdict(found).items()}
    return JSONResponse({**figures, "step": step_at(found.margin_db)})


def linked(
    station: Station, to: tuple[float, float], surroundings: Surroundings, progress: Progress
) -> Link | Reason:
    try:
        return link_to(station, *to, surroundings, progress) or Reason.NO_TERRAIN
    except TooFar:
        return Reason.TOO_FAR


routes = [
    Route("/radio/reach", reach),
    Route("/radio/reach/{key}.png", reach_picture),
    Route("/radio/reach/{key}/reflected", reflected_at),
    Route("/radio/link", link),
]

__all__ = ["routes"]
