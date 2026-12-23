"""search/connection.py: what a search that takes too long answers."""

import asyncio

import pytest
from sqlalchemy.exc import DBAPIError
from starlette.exceptions import HTTPException

from src.fork.search.connection import says_when_too_long


class DatabaseError(Exception):
    def __init__(self, sqlstate: str):
        self.sqlstate = sqlstate


def failing(error: Exception):
    """A search's route that fails with this error."""

    async def search(request):
        raise error

    return says_when_too_long(search)


STOPPED = DBAPIError("SELECT", {}, DatabaseError("57014"))
NO_TABLE = DBAPIError("SELECT", {}, DatabaseError("42P01"))


@pytest.mark.parametrize("error", [STOPPED, ExceptionGroup("searches", [NO_TABLE, STOPPED])])
def test_a_query_stopped_by_the_time_limit_answers_504(error):
    with pytest.raises(HTTPException) as answered:
        asyncio.run(failing(error)(None))
    assert answered.value.status_code == 504


@pytest.mark.parametrize("error", [NO_TABLE, ExceptionGroup("searches", [NO_TABLE])])
def test_another_error_stays_one(error):
    with pytest.raises(type(error)):
        asyncio.run(failing(error)(None))
