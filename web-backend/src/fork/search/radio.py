"""Fork: the search box (search/__init__.py): France's radio sites (the ANFR's: scripts/
extradata/anfr.py) by their ANFR numbers, as Cartoradio and the ANFR's files give
them: a support's ("1502603", up to 7 digits) or a station's ("0670031153", 10
digits). Near a place, by what they're for: nearby.py ("relais près de Molsheim")."""

import json
import re
from typing import Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .matching import table_exists

SUPPORT_NUMBER = re.compile(r"^\d{1,7}$")
STATION_NUMBER = re.compile(r"^\d{10}$")

FOUND = """
    SELECT r.support, r.service, array_to_string(r.operators, ', ') AS operators,
           ST_AsGeoJSON(ST_Transform(r.geometry, 4326)) AS geometry,
           (SELECT c.name FROM extra.commune c WHERE c.code = r.insee) AS town
      FROM extra.radio_site r
     WHERE {condition}
     LIMIT :limit
"""


async def search_radio_sites(database: AsyncConnection, query: str, limit: Optional[int] = 10) -> list[dict]:
    """Radio sites whose support or station number the query is."""
    column = number_column(query.strip())
    if column is None or not await table_exists(database, "extra.radio_site"):
        return []
    number: int | str
    if column == "r.support":
        condition, number = "r.support = :number", int(query)
    else:
        condition, number = "r.stations @> ARRAY[CAST(:number AS text)]", query.strip()
    rows = await database.execute(text(FOUND.format(condition=condition)), {"number": number, "limit": limit})
    return [result(row._mapping) for row in rows]


def number_column(query: str) -> Optional[str]:
    """Which number a query is: a support's, a station's, else none."""
    if STATION_NUMBER.match(query):
        return "r.stations"
    if SUPPORT_NUMBER.match(query):
        return "r.support"
    return None


def result(row) -> dict:
    """A result in the shape the others have (features.py): named by its support's
    number, described by what it's for (the extra module: its service's words)."""
    return {
        "type": "feature",
        "source": "extra",
        "kind": "radio_site",
        "subtype": row["service"],
        "name": f"ANFR {row['support']}",
        "local_name": None,
        "operator": row["operators"] or None,
        "town": row["town"],
        "geometry": json.loads(row["geometry"]),
        "match_rank": 0,
    }
