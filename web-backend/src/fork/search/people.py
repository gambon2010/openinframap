"""Fork: people by name, apart from the search box (for a screen of their own): those
running companies (officers.py) and the elected officials (elected.py), together.

    /search/people?q=&near=lon,lat&closed=0&limit=    (the route: search/__init__.py)
"""

import asyncio

from sqlalchemy.ext.asyncio import AsyncConnection

from .elected import search_elected
from .officers import search_officers


async def search_people(
    database: AsyncConnection, query: str, near: tuple[float, float], limit: int, *, closed: bool
) -> list[dict]:
    """The people the query names, best match first; those with no open
    company too unless `closed` is False."""
    async with asyncio.TaskGroup() as tg:
        elected = tg.create_task(search_elected(database, query, near, limit))
        officers = tg.create_task(search_officers(database, query, near, limit, closed=closed))
    people = sorted([*elected.result(), *officers.result()], key=people_order)
    for person in people:
        del person["match_rank"]
    return people[:limit]


def people_order(person: dict) -> tuple[int, int]:
    """The best match first; for equally good ones the elected officials, then the people
    running an open company (listed first), then the others."""
    if person["kind"] == "elected":
        return person["match_rank"], 0
    first = person["officer"]["companies"][0]["head_office"]
    return person["match_rank"], 2 if first["company"]["closed"] else 1
