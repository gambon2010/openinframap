"""Fork: the search box (search/__init__.py): airports and airfields by their codes, ICAO
("LFST", four letters) or IATA ("SXB", three; an airport can have several: Basel-
Mulhouse's "BSL;MLH;EAP"), from the sites' OpenStreetMap tags (schema/fork/sites.sql:
site_feature). Shown as the site, its codes beside its name."""

import json
import re
from typing import Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .matching import table_exists

CODE = re.compile(r"^[A-Za-z]{3,4}$")

FOUND = """
    SELECT name, kind, tags->'icao' AS icao, tags->'iata' AS iata,
           ST_AsGeoJSON(ST_Transform(ST_PointOnSurface(geometry), 4326)) AS geometry
      FROM site_feature
     WHERE tags->'icao' = :code OR :code = ANY(string_to_array(tags->'iata', ';'))
     ORDER BY importance, name
     LIMIT :limit
"""


async def search_airports(database: AsyncConnection, query: str, limit: Optional[int] = 10) -> list[dict]:
    """The airports and airfields whose ICAO or IATA code the query is."""
    code = query.strip()
    if not CODE.match(code) or not await table_exists(database, "site_feature"):
        return []
    rows = await database.execute(text(FOUND), {"code": code.upper(), "limit": limit})
    return [result(row._mapping) for row in rows]


def result(row) -> dict:
    """A site result (features.py's shape), named with its codes: "Aéroport
    International Strasbourg-Entzheim · LFST, SXB"."""
    codes = ", ".join(codes_of(row["icao"], row["iata"]))
    return {
        "type": "feature",
        "source": "site",
        "kind": row["kind"],
        "subtype": None,
        "name": f"{row['name']} · {codes}" if row["name"] else codes,
        "local_name": None,
        "operator": None,
        "town": None,
        "geometry": json.loads(row["geometry"]),
        "match_rank": 0,
    }


def codes_of(icao: Optional[str], iata: Optional[str]) -> list[str]:
    """Its ICAO code, then its IATA codes ("BSL;MLH;EAP")."""
    codes = [icao] if icao else []
    if iata:
        codes += [code.strip() for code in iata.split(";") if code.strip()]
    return codes
