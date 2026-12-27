"""Fork: the places a directory search can be kept to (filters.py's `area`): the
départements, communes and postcodes whose name or code starts with what's typed."""

from __future__ import annotations

import re

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..search.matching import plain, table_exists

MOST_AREAS = 12
# What a name is compared by: without accents, capitals, hyphens or apostrophes.
COMPARED = "translate(lower(unaccent({name})), '-''’', '   ')"

DEPARTEMENTS = f"""
    SELECT 'departement:' || code AS area, name, code AS within
      FROM extra.departement
     WHERE code = upper(:query) OR {COMPARED.format(name="name")} LIKE :starts
     ORDER BY name
"""
COMMUNES = f"""
    SELECT 'commune:' || c.code AS area, c.name, d.name AS within
      FROM extra.commune c
      JOIN extra.departement d ON d.code = left(c.code, 2)
     WHERE c.code = upper(:query) OR {COMPARED.format(name="c.name")} LIKE :starts
        OR {COMPARED.format(name="c.name")} LIKE :word_starts
     ORDER BY {COMPARED.format(name="c.name")} NOT LIKE :starts, length(c.name), c.name, c.code
     LIMIT {MOST_AREAS}
"""
POSTCODES = f"""
    SELECT 'postcode:' || p.postcode AS area, p.postcode AS name,
           string_agg(c.name, ', ' ORDER BY c.name) AS within
      FROM extra.postcode p JOIN extra.commune c ON c.code = p.commune
     WHERE p.postcode LIKE :starts
     GROUP BY p.postcode
     ORDER BY p.postcode
     LIMIT {MOST_AREAS}
"""


async def areas(database: AsyncConnection, typed: str) -> list[dict]:
    """The areas typed, each as the `area` filter takes it, its name and what tells it
    from the others: its département, its communes, a département's number."""
    query = " ".join(re.sub(r"[-'’%_]", " ", plain(typed)).split())
    if not query or not await table_exists(database, "extra.departement"):
        return []
    searches = [DEPARTEMENTS, COMMUNES]
    if query.isdigit():
        searches.append(POSTCODES)
    values = {"query": query, "starts": f"{query}%", "word_starts": f"% {query}%"}
    found: list[dict] = []
    for search in searches:
        found.extend(dict(row._mapping) for row in await database.execute(text(search), values))
    return found[:MOST_AREAS]


async def departement_names(database: AsyncConnection) -> dict[str, str]:
    if not await table_exists(database, "extra.departement"):
        return {}
    rows = await database.execute(text("SELECT code, name FROM extra.departement"))
    return {row.code: row.name for row in rows}
