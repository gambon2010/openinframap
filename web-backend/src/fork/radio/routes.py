"""Fork: the calls of radio (listed in __init__.py)."""

from __future__ import annotations

import hashlib
from collections.abc import Mapping
from functools import partial

from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from ... import Request, get_db
from ..terrain import elevations, files, obstacles
from ..terrain.bare_ground import bare_ground_outline
from . import clutter
from .clutter import Progress
from .computations import Answer, Computations
from .directions import Surroundings
from .formula import HIGHEST_MHZ, LOWEST_MHZ, Radio
from .picture import REFLECTED, STEPS, picture_of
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

computations = Computations()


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


def key_of(station: Station, heights: obstacles.Heights | None, reflected: bool) -> str:
    question = repr((station, heights, reflected, files.TERRAIN_FILES.version(), clutter.version()))
    return hashlib.sha256(question.encode()).hexdigest()[:32]


async def reach(request: Request) -> Response:
    """{"progress": 0 to 1} while it's computed, then {"picture": its address, "bounds":
    [west, south, east, north], "steps": [{"name", "from_db", "colour", "km2"}...], the
    weakest first, "reflected_km2" (hatched: heard only by way of a tall building),
    "cut_short": heard where the terrain files end, maybe further}."""
    station, heights = asked_station(request.query_params), asked_heights(request.query_params)
    here = (station.radio.longitude, station.radio.latitude)
    if await run_in_threadpool(elevations.elevation, *here) is None:
        raise HTTPException(404, "No terrain there")
    outline = await bare_ground_outline(get_db(request))
    # Without buildings, no walls to send anything on.
    reflected = heights is not None and request.query_params.get("reflections") == "1"
    key = await run_in_threadpool(key_of, station, heights, reflected)
    asked = computations.ask(key, partial(answer, station, Surroundings(heights, outline), reflected))
    if asked.failed:
        computations.forget(key)
        raise HTTPException(500, "The reach couldn't be computed")
    if asked.result is None:
        return JSONResponse({"progress": round(asked.progress, 3)})
    return JSONResponse(described(key, asked.result))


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
    picture = computations.picture(request.path_params["key"])
    if picture is None:
        raise HTTPException(404, "Not computed, or too long ago")
    return Response(picture.png, media_type="image/png", headers=KEPT_BY_BROWSER)


routes = [Route("/radio/reach", reach), Route("/radio/reach/{key}.png", reach_picture)]

__all__ = ["routes"]
