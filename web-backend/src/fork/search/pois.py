"""Fork: the search box (search/__init__.py): points of interest (schema/fork/poi.sql:
search_poi), by name ("paul"), name and town ("paul molsheim"), or kind and town
("boulangerie molsheim", "bakery molsheim"); among equally good matches, the nearest
to the map's centre first (900 Pauls in France: the one near you)."""

import json
import re
from typing import Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .matching import plain, query_params, table_exists

# Their match ranks: as search_features' (0 exact, 1 starts with it, 2 a word does,
# 3 name and town), then a kind and its town.
KIND_AND_TOWN = 4

FOUND = """
    SELECT name, what, {kind_word} AS kind_word, town, floor, building,
           address, opening_hours, phone, website, ST_AsGeoJSON(geometry) AS geometry,
           CASE
               WHEN name_plain = :exact THEN 0
               WHEN substr(name_plain, 1, 20) LIKE :query THEN 1
               WHEN name_plain ~ :word THEN 2
               WHEN {name_and_town} THEN 3
               ELSE {kind_and_town_rank} END AS match_rank
      FROM search_poi
     WHERE substr(name_plain, 1, 20) LIKE :query OR name_plain ~ :word
           OR ({name_and_town}) OR ({kind_and_town})
     ORDER BY match_rank, geometry <-> ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)
     LIMIT :limit
"""


async def search_pois(
    database: AsyncConnection,
    query: str,
    language: str,
    near: tuple[float, float],
    limit: Optional[int] = 10,
) -> list[dict]:
    """Points of interest matching the query, the nearest `near` first among equals."""
    if not await table_exists(database, "search_poi"):
        return []
    query = plain(query)
    params = {**query_params(query, limit), "lon": near[0], "lat": near[1]}
    words = query.split()
    for i, word in enumerate(words):
        params[f"word{i}"] = r"\m" + re.escape(word)
    sql = FOUND.format(
        kind_word="fr" if language == "fr" else "en",
        name_and_town=all_words_in("name_town", words),
        kind_and_town=all_words_in("kind_town", words),
        kind_and_town_rank=KIND_AND_TOWN,
    )
    rows = await database.execute(text(sql), params)
    return [result(row._mapping) for row in rows]


def all_words_in(column: str, words: list[str]) -> str:
    """SQL: every word of a query of several starts a word of the column (one word
    alone is a name, matched above)."""
    if len(words) < 2:
        return "FALSE"
    return " AND ".join(f"{column} ~ :word{i}" for i in range(len(words)))


def result(row) -> dict:
    """A search result in the shape the others have (features.py), with its card's
    details."""
    return {
        "type": "feature",
        "source": "osm",
        "kind": "poi",
        "subtype": row["kind_word"] or row["what"],
        "name": row["name"],
        "local_name": None,
        "operator": None,
        "town": row["town"],
        "geometry": json.loads(row["geometry"]),
        "match_rank": row["match_rank"],
        "details": details(row),
    }


def details(row) -> dict:
    """What its card shows: where (its building and floor, its address), opening
    hours, phone, website; those not given left out."""
    given = ("building", "floor", "address", "opening_hours", "phone", "website")
    return {key: row[key] for key in given if row[key]}
