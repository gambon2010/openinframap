"""Fork: the search box (search/__init__.py): an OpenStreetMap or Wikidata id ("way
4487769", "w4487769", an openstreetmap.org link; "Q12345", a wikidata.org link): the
objects the fork keeps (osm_object: named buildings, points of interest, places,
sites), and the power plants by Wikidata id (upstream's osm_power_plant: nuclear and
large plants carry theirs)."""

import json
import re
from typing import Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .matching import table_exists

# "way 4487769", "w4487769", "node/123", ".../relation/6#map=..." (the element's kind's
# first letter is osm_object's id prefix).
OSM_ID = re.compile(r"^(?:.*openstreetmap\.org/)?(node|way|relation|n|w|r)\s*[/ ]?\s*(\d+)(?:[#?].*)?$", re.I)
WIKIDATA_ID = re.compile(r"^(?:.*wikidata\.org/(?:wiki|entity)/)?(q\d+)$", re.I)
KINDS = {"n": "node", "w": "way", "r": "relation"}

BY_OSM_ID = """
    SELECT osm_id, name, ST_AsGeoJSON(ST_Transform(point, 4326)) AS geometry
      FROM osm_object WHERE osm_id = :id
"""
BY_WIKIDATA_ID = """
    SELECT osm_id, name, ST_AsGeoJSON(ST_Transform(point, 4326)) AS geometry
      FROM osm_object WHERE tags ? 'wikidata' AND tags->>'wikidata' = :id
    UNION ALL
    SELECT 'power plant', tags->'name', ST_AsGeoJSON(ST_Transform(ST_PointOnSurface(geometry), 4326))
      FROM osm_power_plant WHERE tags->'wikidata' = :id
    LIMIT :limit
"""


def osm_id(query: str) -> Optional[str]:
    """osm_object's id a query names ("w4487769"), else None."""
    found = OSM_ID.match(query.strip())
    if not found:
        return None
    return found[1][0].lower() + found[2]


def wikidata_id(query: str) -> Optional[str]:
    """The Wikidata id a query names ("Q12345"), else None."""
    found = WIKIDATA_ID.match(query.strip())
    return found[1].upper() if found else None


async def search_ids(database: AsyncConnection, query: str, limit: Optional[int] = 10) -> list[dict]:
    """The objects an OpenStreetMap or Wikidata id names."""
    by_osm, by_wikidata = osm_id(query), wikidata_id(query)
    if not (by_osm or by_wikidata) or not await table_exists(database, "osm_object"):
        return []
    if by_osm:
        rows = await database.execute(text(BY_OSM_ID), {"id": by_osm})
        return [result(row._mapping, element(by_osm)) for row in rows]
    rows = await database.execute(text(BY_WIKIDATA_ID), {"id": by_wikidata, "limit": limit})
    return [result(row._mapping, f"Wikidata {by_wikidata}") for row in rows]


def element(id_: str) -> str:
    """An id in words: "way 4487769" from "w4487769"."""
    return f"{KINDS[id_[0]]} {id_[1:]}"


def result(row, said: str) -> dict:
    """A result in the shape the others have (features.py), the id it was found by its
    detail (named by it when the object has no name)."""
    return {
        "type": "feature",
        "source": "osm",
        "kind": "osm_id",
        "subtype": None,
        "name": row["name"] or said,
        "local_name": None,
        "operator": None,
        "town": None,
        "detail": said,
        "geometry": json.loads(row["geometry"]),
        "match_rank": 0,
    }
