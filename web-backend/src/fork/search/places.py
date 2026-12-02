"""Fork: the search box (search/__init__.py): cities, towns, villages… (schema/fork/places.sql)."""

import json
import re
from typing import Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ...views.search import country_alpha_2
from .matching import Bounds, name_match, plain, query_params, table_exists, within
from .ranking import PLACE_ORDER


# A place mapped both as a point and as an area shows up twice; results with
# the same name and type closer than this (degrees, ~5 km) are merged.
DUPLICATE_DISTANCE = 0.05


# The name without accents starts with the query or has a word that does.
PLAIN_NAME_MATCH = "(substr(name_plain, 1, 20) LIKE :plain_start OR name_plain ~ :plain_word)"


def plain_params(query: str) -> dict:
    """The query without accents, as name_plain is matched."""
    asked = plain(query).strip()
    return {"plain_exact": asked, "plain_start": f"{asked}%", "plain_word": r"\m" + re.escape(asked)}


def plain_match_rank(language: str) -> str:
    """SQL: 0 = exact name, 1 = it starts with the query, 2 = a word does (the name
    without accents, or in the language)."""
    return f"""CASE
            WHEN name_plain = :plain_exact OR lower(tags->'name:{language}') = :exact THEN 0
            WHEN substr(name_plain, 1, 20) LIKE :plain_start
                OR substr(lower(tags->'name:{language}'), 1, 20) LIKE lower(:query) THEN 1
            ELSE 2 END"""


async def search_places(
    database: AsyncConnection,
    query: str,
    language: str,
    limit: Optional[int] = 10,
    bounds: Optional[Bounds] = None,
) -> list[dict]:
    """Cities, towns, villages… from the local database (fork: replaces OpenCage);
    inside the bounds when given."""
    if not await table_exists(database, "osm_place"):
        return []  # database built before places were imported
    # The country is optional here, so place search also works without EEZ data.
    if await table_exists(database, "countries.country_eez_sub"):
        country = """(SELECT c.iso_sov1 FROM countries.country_eez_sub AS c
                       WHERE ST_Intersects(c.geom, ST_PointOnSurface(osm_place.geometry)) LIMIT 1)"""
    else:
        country = "NULL"
    place_order = " ".join(f"WHEN '{t}' THEN {i}" for i, t in enumerate(PLACE_ORDER))
    params = query_params(query, limit)
    params["limit"] = (limit or 10) * 3  # room for merging duplicates
    # The name matched without accents (name_plain); a name in the language as written.
    params.update(plain_params(query))
    in_view, view = within("geometry", 3857, bounds)
    params.update(view)
    result = await database.execute(
        text(
            f"""
        SELECT
            osm_id,
            name,
            tags->'name:{language}' AS loc_name,
            type,
            convert_integer(NULLIF(population, '')) AS population,
            {country} AS country,
            ST_AsGeoJSON(ST_Transform(ST_PointOnSurface(geometry), 4326)) AS geometry,
            {plain_match_rank(language)} AS match_rank
        FROM osm_place
        WHERE ({PLAIN_NAME_MATCH} OR {name_match(f"tags->'name:{language}'")}) AND {in_view}
        ORDER BY match_rank, CASE type {place_order} ELSE 99 END,
            convert_integer(NULLIF(population, '')) DESC NULLS LAST, name, osm_id
        LIMIT :limit
        """
        ),
        params,
    )
    places: list[dict] = []
    for row in result:
        geometry = json.loads(row._mapping["geometry"])
        name = row._mapping["loc_name"] or row._mapping["name"]
        lon, lat = geometry["coordinates"]
        if any(
            p["name"].lower() == name.lower()
            and p["place_type"] == row._mapping["type"]
            and abs(p["geometry"]["coordinates"][0] - lon) < DUPLICATE_DISTANCE
            and abs(p["geometry"]["coordinates"][1] - lat) < DUPLICATE_DISTANCE
            for p in places
        ):
            continue
        places.append(
            {
                "type": "place",
                "id": row._mapping["osm_id"],
                "name": name,
                "local_name": row._mapping["name"],
                "place_type": row._mapping["type"],
                "population": row._mapping["population"],
                "country": country_alpha_2(row._mapping["country"]) if row._mapping["country"] else None,
                "geometry": geometry,
                "match_rank": row._mapping["match_rank"],
            }
        )
    return places[:limit]
