"""Fork: the search box (search/__init__.py): France's communes by INSEE code
("67482", Corsica's "2A004") or postcode ("67000": every commune it covers), and their
neighbourhoods by name ("Neudorf"), by INSEE's code ("6748224") or by the short codes
the building numbers write ("STR-NES"), from the extra data (scripts/extradata/
communes.py, postcodes.py, neighbourhoods.py). A five-digit query is looked up both as
an INSEE code and as a postcode, each result saying which."""

import json
import re
from typing import Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .matching import plain, query_params, table_exists

INSEE_CODE = re.compile(r"^(\d{5}|2[AB]\d{3})$", re.IGNORECASE)
POSTCODE = re.compile(r"^\d{5}$")
# A neighbourhood's code: its commune's INSEE code and its two digits (IRIS's grand quartier).
NEIGHBOURHOOD_CODE = re.compile(r"^(\d{7}|2[AB]\d{5})$", re.IGNORECASE)
# The building numbers' start: the commune's and the neighbourhood's short codes ("STR-NES").
SHORT_CODES = re.compile(r"^([a-z]{3})-([a-z]{3})$", re.IGNORECASE)

# Where each is, and its extent ([west, south, east, north]).
PLACED = """ST_AsGeoJSON(ST_Transform(ST_PointOnSurface({g}), 4326)) AS geometry,
            ST_XMin(ST_Transform({g}, 4326)) AS west, ST_YMin(ST_Transform({g}, 4326)) AS south,
            ST_XMax(ST_Transform({g}, 4326)) AS east, ST_YMax(ST_Transform({g}, 4326)) AS north"""

COMMUNE_BY_CODE = f"""
    SELECT 'commune' AS kind, c.name, c.code AS detail, NULL AS town, 0 AS match_rank,
           {PLACED.format(g="c.geometry")}
      FROM extra.commune c WHERE c.code = upper(:code)
"""
COMMUNES_BY_POSTCODE = f"""
    SELECT 'postcode' AS kind, c.name, p.postcode AS detail, NULL AS town, 0 AS match_rank,
           {PLACED.format(g="c.geometry")}
      FROM extra.postcode p JOIN extra.commune c ON c.code = p.commune
     WHERE p.postcode = :code
     ORDER BY c.name
"""
NEIGHBOURHOOD_BY_CODE = f"""
    SELECT 'neighbourhood' AS kind, n.name, n.code AS detail, c.name AS town, 0 AS match_rank,
           {PLACED.format(g="n.geometry")}
      FROM extra.neighbourhood n JOIN extra.commune c ON c.code = n.commune
     WHERE n.code = upper(:code)
"""
NEIGHBOURHOODS_BY_SHORT_CODES = f"""
    SELECT 'neighbourhood' AS kind, n.name, upper(c.abbreviation || '-' || n.abbreviation) AS detail,
           c.name AS town, 0 AS match_rank, {PLACED.format(g="n.geometry")}
      FROM extra.neighbourhood n JOIN extra.commune c ON c.code = n.commune
     WHERE upper(c.abbreviation) = upper(:commune) AND upper(n.abbreviation) = upper(:neighbourhood)
"""
# By name: 0 exact, 1 starts with it, 2 a word does (as the other searches).
NEIGHBOURHOODS_BY_NAME = f"""
    SELECT 'neighbourhood' AS kind, n.name, n.code AS detail, c.name AS town,
           CASE WHEN lower(unaccent(n.name)) = :exact THEN 0
                WHEN lower(unaccent(n.name)) LIKE :query THEN 1
                ELSE 2 END AS match_rank,
           {PLACED.format(g="n.geometry")}
      FROM extra.neighbourhood n JOIN extra.commune c ON c.code = n.commune
     WHERE lower(unaccent(n.name)) LIKE :query OR lower(unaccent(n.name)) ~ :word
     ORDER BY match_rank, n.name
     LIMIT :limit
"""


async def search_communes(database: AsyncConnection, query: str, limit: Optional[int] = 10) -> list[dict]:
    """Communes and neighbourhoods the query names or codes (none without the extra data)."""
    if not await table_exists(database, "extra.commune"):
        return []
    query = query.strip()
    found: list[dict] = []
    for sql, params in lookups(query, limit):
        rows = await database.execute(text(sql), params)
        found.extend(result(row._mapping) for row in rows)
    return found


def lookups(query: str, limit: Optional[int]) -> list[tuple[str, dict]]:
    """The queries a search runs: by code when it looks like one, by name otherwise."""
    if NEIGHBOURHOOD_CODE.match(query):
        return [(NEIGHBOURHOOD_BY_CODE, {"code": query})]
    short = SHORT_CODES.match(query)
    if short:
        return [(NEIGHBOURHOODS_BY_SHORT_CODES, {"commune": short[1], "neighbourhood": short[2]})]
    found: list[tuple[str, dict]] = []
    if INSEE_CODE.match(query):
        found.append((COMMUNE_BY_CODE, {"code": query}))
    if POSTCODE.match(query):
        found.append((COMMUNES_BY_POSTCODE, {"code": query}))
    if found:
        return found
    return [(NEIGHBOURHOODS_BY_NAME, query_params(plain(query), limit))]


def result(row) -> dict:
    """A search result in the shape the others have (features.py), with its code
    (detail) and the extent the map fits."""
    return {
        "type": "feature",
        "source": "extra",
        "kind": row["kind"],
        "subtype": None,
        "name": row["name"],
        "local_name": None,
        "operator": None,
        "town": row["town"],
        "detail": row["detail"],
        "geometry": json.loads(row["geometry"]),
        "extent": [row["west"], row["south"], row["east"], row["north"]],
        "match_rank": row["match_rank"],
    }
