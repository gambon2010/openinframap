"""Fork: the search box (search/__init__.py): streets, rivers, canals and streams, lakes,
bridges, tunnels, peaks, passes and natural features (forests, glaciers, valleys, cliffs,
caves, springs) (schema/fork/search-places.sql: search_place_more,
a street's pieces grouped), by name ("rue de la gare") or name and town ("rue de la
gare molsheim"); among equally good matches, the nearest to the map's centre first
(thousands of "Rue de la Gare" in France: the one near you)."""

import json
import re
from typing import Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .matching import plain, query_params, table_exists

# Their match ranks: as search_features' (0 exact, 1 starts with it, 2 a word does,
# 3 name and town); exact also a part or the name without its article ("rhin": "Le
# Rhin / Rhein", search-places.sql's oim_name_variants).
FOUND = """
    SELECT name, kind, subtype, town, detail, landmark_size, ST_AsGeoJSON(geometry) AS geometry,
           west, south, east, north,
           CASE
               WHEN name_plain = :exact OR name_variants @> ARRAY[CAST(:exact AS text)] THEN 0
               WHEN substr(name_plain, 1, 20) LIKE :query THEN 1
               WHEN name_plain ~ :word THEN 2
               ELSE 3 END AS match_rank
      FROM search_place_more
     WHERE substr(name_plain, 1, 20) LIKE :query OR name_plain ~ :word
           OR name_variants @> ARRAY[CAST(:exact AS text)] OR ({name_and_town})
     ORDER BY match_rank, {major_first}, landmark_size DESC NULLS LAST,
              geometry <-> ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)
     LIMIT :limit
"""


# Rivers, canals, lakes and peaks before the nearest streets and streams of their name,
# the largest first (ranking.py ranks them with the big places: from Paris, the Loire
# is beyond six drains called "La Loire", Mont Blanc beyond four hills of its name).
MAJOR_FIRST = "CASE WHEN kind IN ('peak', 'water') OR subtype IN ('river', 'canal') THEN 0 ELSE 1 END"


async def search_streets(
    database: AsyncConnection, query: str, near: tuple[float, float], limit: Optional[int] = 10
) -> list[dict]:
    """Streets, waters, bridges, tunnels, peaks and passes matching the query, the
    nearest `near` first among equals."""
    if not await table_exists(database, "search_place_more"):
        return []  # database built before streets were searched
    query = plain(query)
    params = {**query_params(query, limit), "lon": near[0], "lat": near[1]}
    words = query.split()
    for i, word in enumerate(words):
        params[f"word{i}"] = r"\m" + re.escape(word)
    sql = FOUND.format(name_and_town=all_words_in_town(words), major_first=MAJOR_FIRST)
    rows = await database.execute(text(sql), params)
    return [result(row._mapping) for row in rows]


def all_words_in_town(words: list[str]) -> str:
    """SQL: every word of a query of several starts a word of the name and its town
    (one word alone is a name, matched above)."""
    if len(words) < 2:
        return "FALSE"
    return " AND ".join(f"name_town ~ :word{i}" for i in range(len(words)))


def result(row) -> dict:
    """A search result in the shape the others have (features.py), with the extent the
    map fits ([west, south, east, north]; none for a peak or pass, a point)."""
    return {
        "type": "feature",
        "source": "osm",
        "kind": row["kind"],
        "subtype": row["subtype"],
        "name": row["name"],
        "local_name": None,
        "operator": None,
        "town": row["town"],
        "detail": row["detail"],
        "landmark_size": row["landmark_size"],
        "geometry": json.loads(row["geometry"]),
        "extent": extent(row),
        "match_rank": row["match_rank"],
    }


def extent(row) -> Optional[list[float]]:
    """[west, south, east, north], or None for a point."""
    if row["west"] is None or (row["west"] == row["east"] and row["south"] == row["north"]):
        return None
    return [row["west"], row["south"], row["east"], row["north"]]
