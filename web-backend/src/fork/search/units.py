"""Fork: the search box (search/__init__.py): the French Army's units by abbreviation or
name ("2e REP", "2eme rep", "1 RPIMa", "régiment de marche du Tchad"), shown at their
garrison's main military site (schema/fork/military-units.sql: search_unit)."""

import json
from typing import Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .matching import plain, query_params, table_exists

FOUND = """
    SELECT abbreviation, name, town, site, ST_AsGeoJSON(geometry) AS geometry,
           CASE WHEN unit_key = oim_unit_key(:query) THEN 0
                WHEN lower(unaccent(name)) = :exact THEN 0
                WHEN lower(unaccent(name)) LIKE :query_start THEN 1
                ELSE 2 END AS match_rank
      FROM search_unit
     WHERE unit_key = oim_unit_key(:query) OR words LIKE :query_start OR words ~ :word
     ORDER BY match_rank, abbreviation
     LIMIT :limit
"""


async def search_units(database: AsyncConnection, query: str, limit: Optional[int] = 10) -> list[dict]:
    """The units the query names (none before military-units.sql ran)."""
    asked = plain(query).strip()
    if len(asked) < 3 or not await table_exists(database, "search_unit"):
        return []
    params = {**query_params(asked, limit), "query": asked, "query_start": f"{asked}%"}
    rows = await database.execute(text(FOUND), params)
    return [result(row._mapping) for row in rows]


def result(row) -> dict:
    """A result in the shape the others have (features.py): the unit, at its site."""
    return {
        "type": "feature",
        "source": "osm",
        "kind": "military_unit",
        "subtype": None,
        "name": f"{row['abbreviation']} · {row['name']}",
        "local_name": None,
        "operator": None,
        "town": row["town"],
        "detail": row["site"],
        "geometry": json.loads(row["geometry"]),
        "match_rank": row["match_rank"],
    }
