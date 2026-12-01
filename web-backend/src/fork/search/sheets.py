"""Fork: the search box (search/__init__.py): IGN's 1:25 000 sheets (the extra data:
scripts/extradata/ign_sheets.py), by number ("097_028", "97 28") or by a word for a
map and the sheet's title ("carte molsheim", "feuille chamonix", "sheet erstein");
picked, the map fits the sheet and draws its outline."""

import json
import re
from dataclasses import dataclass
from typing import Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .matching import plain, table_exists

# IGN's numbers: a row and a column ("097_028"; "975_0102" overseas), written with
# or without their zeros, joined by an underscore, a space, a dot or a dash.
NUMBER = re.compile(r"^(\d{1,3})[ _.-](\d{1,4})$")
# A sheet by its title: one of these words first ("carte molsheim").
TITLE = re.compile(r"^(?:carte|feuille|sheet|map|top ?25|scan ?25)\s+(.+)$")
# An outline's detail kept for drawing it (degrees: about 10 m).
OUTLINE_DETAIL = 0.0001

FOUND = """
    SELECT number, title, edition,
           ST_AsGeoJSON(ST_Transform(ST_PointOnSurface(geometry), 4326)) AS point,
           ST_AsGeoJSON(ST_SimplifyPreserveTopology(ST_Transform(geometry, 4326), :detail)) AS outline,
           ST_XMin(e) AS west, ST_YMin(e) AS south, ST_XMax(e) AS east, ST_YMax(e) AS north
      FROM (SELECT *, ST_Transform(ST_Envelope(geometry), 4326) AS e FROM extra.map_sheet) s
     WHERE {condition}
     ORDER BY number
     LIMIT :limit
"""


@dataclass(frozen=True)
class SheetQuery:
    condition: str  # SQL
    params: dict


def parse(query: str) -> Optional[SheetQuery]:
    """What a query asks of the sheets: a number, or a title after a word for a map."""
    asked = plain(query).strip()
    number = NUMBER.match(asked)
    if number:
        return SheetQuery(
            "split_part(number, '_', 1)::int = :row AND split_part(number, '_', 2)::int = :column",
            {"row": int(number[1]), "column": int(number[2])},
        )
    title = TITLE.match(asked)
    if title:
        return SheetQuery("lower(unaccent(title)) LIKE :title", {"title": f"{title[1]}%"})
    return None


async def search_sheets(database: AsyncConnection, query: str, limit: Optional[int] = 10) -> list[dict]:
    """The sheets the query names (none without the extra data)."""
    asked = parse(query)
    if asked is None or not await table_exists(database, "extra.map_sheet"):
        return []
    sql = FOUND.format(condition=asked.condition)
    rows = await database.execute(text(sql), {**asked.params, "detail": OUTLINE_DETAIL, "limit": limit})
    return [result(row._mapping) for row in rows]


def result(row) -> dict:
    """A result in the shape the others have (communes.py), with its outline to draw."""
    return {
        "type": "feature",
        "source": "extra",
        "kind": "map_sheet",
        "subtype": None,
        "name": f"{row['number']} {row['title']}",
        "local_name": None,
        "operator": None,
        "town": None,
        "detail": str(row["edition"]) if row["edition"] else None,
        "geometry": json.loads(row["point"]),
        "outline": json.loads(row["outline"]),
        "extent": [row["west"], row["south"], row["east"], row["north"]],
        "match_rank": 0,
    }
