"""Fork: the searches' database connection (search/__init__.py): its settings, for the
length of a request, and what's answered when a search takes too long."""

from collections.abc import Awaitable, Callable
from functools import wraps

from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.exceptions import HTTPException
from starlette.responses import Response

from ... import Request

SETTINGS = [
    # Each search's SQL planned with the words searched, never a plan reused for any
    # words: after a few runs PostgreSQL may keep a "generic" plan for a prepared
    # statement, and for the companies' words (37 million rows) it walked them all from
    # the map's centre (5 minutes for "LFST" where the words' index takes 18 ms).
    "SET LOCAL plan_cache_mode = force_custom_plan",
    # Room for the full-text indexes' matches: with PostgreSQL's 4 MB a common name's
    # ("jean martin") are kept as whole pages, every row in them checked again (28 s,
    # now 0.4 s).
    "SET LOCAL work_mem = '64MB'",
    # PostgreSQL compiles the queries it expects to be long: 0.3 s lost on searches that
    # take less ("jean martin": 0.4 s, 0.06 s without).
    "SET LOCAL jit = off",
    # A query is stopped after this long: it went on in the database after the browser
    # had given up (10 minutes once, holding its tables).
    "SET LOCAL statement_timeout = '15s'",
]
# PostgreSQL's code for a query stopped (query_canceled).
QUERY_STOPPED = "57014"


async def set_up_connection(database: AsyncConnection) -> None:
    """The searches' settings, until the request's transaction ends."""
    for setting in SETTINGS:
        await database.execute(text(setting))


def says_when_too_long(
    search: Callable[[Request], Awaitable[Response]],
) -> Callable[[Request], Awaitable[Response]]:
    """A search's route, answering 504 when one of its queries is stopped for taking
    too long."""

    @wraps(search)
    async def answer(request: Request) -> Response:
        try:
            return await search(request)
        except (DBAPIError, ExceptionGroup) as error:
            if not took_too_long(error):
                raise
            raise HTTPException(504, "The search took too long: add a word or a town.") from error

    return answer


def took_too_long(error: Exception) -> bool:
    """Whether the error is a query stopped by the time limit, alone or among those of
    searches run together (an ExceptionGroup)."""
    if isinstance(error, ExceptionGroup):
        return any(took_too_long(one) for one in error.exceptions)
    return isinstance(error, DBAPIError) and getattr(error.orig, "sqlstate", None) == QUERY_STOPPED
