"""Fork: the directory's routes (__init__.py says what each answers)."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from functools import wraps

from asyncpg.exceptions import QueryCanceledError
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse, Response, StreamingResponse
from starlette.routing import Route

from ... import Request, get_db
from ..background import MEDIA_TYPE
from ..search.connection import set_up_connection
from ..search.matching import table_exists
from ..tile_answers import tile_coordinates
from .areas import areas, departement_names
from .choices import choices
from .filters import Filters, WrongFilter, read_filters, search_key
from .found import MOST_FOUND, Found, TooMany, find, summary
from .kept import KeptSearches
from .pages import MOST_IN_FILE, VIEW_PARAMETERS, View, csv_file, ids_of, read_view, results
from .tiles import tile

MOST_DEPARTEMENTS = 5
# The searches' settings, but for these.
SETTINGS = [
    # Reading every company takes 2 to 5 seconds, longer from the disk.
    "SET LOCAL statement_timeout = '30s'",
    # Large joins shared between processes ran out of the database container's shared
    # memory, and failed.
    "SET LOCAL enable_parallel_hash = off",
]
# When the data was last imported: a search kept from before isn't used again.
IMPORTED = """
    SELECT string_agg(source || imported_at, ',' ORDER BY source) FROM extra.source
     WHERE source IN ('fr-sirene', 'fr-inpi-rne', 'fr-elected')
"""

SEARCHES = KeptSearches()

type Answer = Callable[[Request], Awaitable[Response]]


def explains_refusals(answer: Answer) -> Answer:
    """What a search can't do, as an HTTP answer: a wrong filter 400, too much found 413,
    too long 504."""

    @wraps(answer)
    async def explained(request: Request) -> Response:
        try:
            return await answer(request)
        except WrongFilter as error:
            raise HTTPException(400, str(error)) from error
        except TooMany as error:
            raise HTTPException(413, f"Over {MOST_FOUND:,} found: add a filter.") from error
        except QueryCanceledError as error:
            raise HTTPException(504, "The search took too long: add a filter.") from error

    return explained


async def search_of(request: Request) -> tuple[Found, View]:
    """What the address's filters find, and the part of it asked for."""
    asked = request.query_params
    filters = read_filters({name: value for name, value in asked.items() if name not in VIEW_PARAMETERS})
    if not filters.narrowed:
        raise WrongFilter("at least one filter")
    view = read_view(asked)
    database = get_db(request)
    if not await table_exists(database, "extra.company"):
        raise HTTPException(404, "No companies here: import fr-sirene.")
    imported = (await database.execute(text(IMPORTED))).scalar()
    return await SEARCHES.get(f"{imported} {search_key(filters)}", lambda: run(database, filters)), view


async def run(database: AsyncConnection, filters: Filters) -> Found:
    await set_up_connection(database)
    for setting in SETTINGS:
        await database.execute(text(setting))
    return await find(database, filters)


@explains_refusals
async def found(request: Request) -> Response:
    search, _ = await search_of(request)
    said = await run_in_threadpool(summary, search, MOST_DEPARTEMENTS)
    names = await departement_names(get_db(request))
    for departement in said["departements"]:
        departement["name"] = names.get(departement["code"], departement["code"])
    return JSONResponse(said)


@explains_refusals
async def found_tile(request: Request) -> Response:
    coordinates = tile_coordinates(request)
    if coordinates is None:
        return Response(status_code=404)
    search, _ = await search_of(request)
    data = await run_in_threadpool(tile, search, *coordinates)
    headers = {"Cache-Control": "private, max-age=300"}
    if data is None:
        return Response(status_code=204, headers=headers)
    return Response(data, media_type=MEDIA_TYPE, headers=headers)


@explains_refusals
async def found_page(request: Request) -> Response:
    search, view = await search_of(request)
    count, ids = await run_in_threadpool(ids_of, search, view)
    return JSONResponse({"count": count, "results": await results(get_db(request), ids)})


@explains_refusals
async def found_file(request: Request) -> Response:
    search, _ = await search_of(request)
    if len(search) > MOST_IN_FILE:
        raise HTTPException(413, f"Over {MOST_IN_FILE:,} found: too many for a file.")
    return StreamingResponse(
        csv_file(get_db(request), search.ids.tolist()),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="companies.csv"'},
    )


async def areas_named(request: Request) -> Response:
    return JSONResponse(await areas(get_db(request), request.query_params.get("query", "")))


async def filter_choices(request: Request) -> Response:
    database = get_db(request)
    if not await table_exists(database, "extra.legal_form"):
        raise HTTPException(404, "No companies here: import fr-sirene.")
    return JSONResponse(await choices(database))


routes = [
    Route("/directory/found", found),
    Route("/directory/tiles/{z}/{x}/{y}.mvt", found_tile),
    Route("/directory/page", found_page),
    Route("/directory/file", found_file),
    Route("/directory/areas", areas_named),
    Route("/directory/choices", filter_choices),
]
