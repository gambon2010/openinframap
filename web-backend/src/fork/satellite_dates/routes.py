"""Fork: the calls of satellite_dates (listed in __init__.py)."""

from __future__ import annotations

from collections.abc import Collection
from datetime import date
from pathlib import Path
from typing import Any

import httpx
from rasterio.errors import RasterioError  # type: ignore[import-untyped]
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException
from starlette.responses import FileResponse, JSONResponse, Response
from starlette.routing import Route

from ... import Request, get_db, path_param
from ..userdata.layers import read_json
from ..userdata.users import User, current_user
from . import places
from .downloads import Downloads
from .passes import NoPass, Passes
from .places import Place
from .squares import Area
from .store import Store

# An image of a day never changes.
KEPT_BY_BROWSER = {"Cache-Control": "private, max-age=31536000, immutable"}
UNREACHABLE = "The satellite images can't be reached"

store = Store()
passes = Passes(store)
downloads = Downloads(passes)


def asked_area(value: Any) -> Area:
    try:
        return Area.named(str(value))
    except ValueError as error:
        raise HTTPException(400, str(error)) from error


def asked_day(value: Any) -> date:
    try:
        return date.fromisoformat(str(value))
    except ValueError as error:
        raise HTTPException(400, f"Not a day: {value!r}") from error


def asked_days(value: Any) -> list[date]:
    if not isinstance(value, list):
        raise HTTPException(400, "days: a list")
    return [asked_day(each) for each in value]


def must_be_writable() -> None:
    if not store.is_writable:
        raise HTTPException(409, "Nothing can be downloaded here: the images' folder is read-only")


def place_json(place: Place, others: Collection[Place], user: User) -> dict[str, Any]:
    saved = [day for day in place.days if store.has(place.area, day)]
    progress = downloads.places.get(place.id)
    return {
        "id": place.id,
        "name": place.name,
        "area": place.area.name,
        "days": [str(day) for day in saved],
        "missing": [str(day) for day in place.days if day not in saved],
        "bytes": store.size(places.only_of(place, others)),
        "may_delete": places.may_delete(user, place),
        "download": progress
        and {
            "running": bool(progress.waiting),
            "done": progress.done,
            "total": progress.total,
            "trouble": progress.trouble,
        },
    }


async def every_place(request: Request) -> Response:
    found = await places.all_places(get_db(request))
    user = current_user(request)
    listed = await run_in_threadpool(lambda: [place_json(place, found, user) for place in found])
    return JSONResponse({"writable": store.is_writable, "places": listed})


async def new_place(request: Request) -> Response:
    must_be_writable()
    db, body = get_db(request), await read_json(request)
    area, days = asked_area(body.get("area")), asked_days(body.get("days"))
    place_id = await places.make_place(db, current_user(request), places.asked_name(body.get("name")), area)
    await places.add_days(db, place_id, days)
    downloads.ask(await places.place(db, place_id), days)
    return JSONResponse({"id": place_id})


async def add_days(request: Request) -> Response:
    must_be_writable()
    db, place_id = get_db(request), path_param(request, "id", int)
    days = asked_days((await read_json(request)).get("days"))
    await places.add_days(db, place_id, days)
    downloads.ask(await places.place(db, place_id), days)
    return Response(status_code=204)


async def rename_place(request: Request) -> Response:
    db, place_id = get_db(request), path_param(request, "id", int)
    name = places.asked_name((await read_json(request)).get("name"))
    await places.rename(db, place_id, name)
    return Response(status_code=204)


async def deletable(request: Request) -> tuple[Place, list[Place]]:
    """The place asked for, and every place; 403 if it isn't theirs to delete."""
    must_be_writable()
    db = get_db(request)
    place = await places.place(db, path_param(request, "id", int))
    if not places.may_delete(current_user(request), place):
        raise HTTPException(403, "Only whoever made this place, or an admin, deletes its images")
    return place, await places.all_places(db)


async def delete_place(request: Request) -> Response:
    place, every = await deletable(request)
    downloads.stop(place.id)
    await places.delete_place(get_db(request), place.id)
    await run_in_threadpool(store.delete, places.only_of(place, every))
    await run_in_threadpool(store.delete_looks, place.area)
    return Response(status_code=204)


async def delete_day(request: Request) -> Response:
    place, every = await deletable(request)
    day = asked_day(request.path_params["day"])
    downloads.forget(place.id, day)
    await places.remove_day(get_db(request), place.id, day)
    its_squares = {(square, on) for square, on in places.only_of(place, every) if on == day}
    await run_in_threadpool(store.delete, its_squares)
    return Response(status_code=204)


async def stop_download(request: Request) -> Response:
    downloads.stop(path_param(request, "id", int))
    return Response(status_code=204)


async def passes_between(request: Request) -> Response:
    """With the clouds of the whole 110 km image, and the name of the place."""
    must_be_writable()
    asked = request.query_params
    area = asked_area(asked.get("area"))
    try:
        found = await passes.between(area, asked_day(asked.get("first")), asked_day(asked.get("last")))
    except httpx.HTTPError as error:
        raise HTTPException(502, UNREACHABLE) from error
    days = [
        {"day": str(day), "cloud": round(min(scene.cloud for scene in scenes))}
        for day, scenes in found.items()
    ]
    return JSONResponse({"name": await places.commune_at(get_db(request), area), "days": days})


async def look(request: Request) -> Response:
    must_be_writable()
    area, day = asked_area(request.path_params["area"]), asked_day(request.path_params["day"])
    try:
        found = await passes.look(area, day)
    except NoPass as error:
        raise HTTPException(404, "No image that day") from error
    except (httpx.HTTPError, RasterioError) as error:
        raise HTTPException(502, UNREACHABLE) from error
    return JSONResponse(
        {
            "clearness": found.clearness,
            "masked": found.masked,
            "white": found.white,
            "covered": found.covered,
        }
    )


async def look_picture(request: Request) -> Response:
    area, day = asked_area(request.path_params["area"]), asked_day(request.path_params["day"])
    return await image(store.look_file(area, day))


async def square_picture(request: Request) -> Response:
    square = path_param(request, "x", int), path_param(request, "y", int)
    return await image(store.square_file(square, asked_day(request.path_params["day"])))


async def image(file: Path) -> Response:
    if not await run_in_threadpool(file.is_file):
        return Response(status_code=404)
    return FileResponse(file, media_type="image/webp", headers=KEPT_BY_BROWSER)


BASE = "/satellite-dates"
routes = [
    Route(f"{BASE}/places", every_place, methods=["GET"]),
    Route(f"{BASE}/places", new_place, methods=["POST"]),
    Route(f"{BASE}/places/{{id}}", rename_place, methods=["PATCH"]),
    Route(f"{BASE}/places/{{id}}", delete_place, methods=["DELETE"]),
    Route(f"{BASE}/places/{{id}}/days", add_days, methods=["POST"]),
    Route(f"{BASE}/places/{{id}}/days/{{day}}", delete_day, methods=["DELETE"]),
    Route(f"{BASE}/places/{{id}}/download", stop_download, methods=["DELETE"]),
    Route(f"{BASE}/passes", passes_between),
    Route(f"{BASE}/looks/{{area}}/{{day}}.webp", look_picture),
    Route(f"{BASE}/looks/{{area}}/{{day}}", look),
    Route(f"{BASE}/squares/{{x}}/{{y}}/{{day}}.webp", square_picture),
]
