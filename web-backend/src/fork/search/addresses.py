"""Fork: the search box (search/__init__.py): France's addresses (the Base Adresse
Nationale, scripts/extradata/ban.py): a number, its suffix if any, and a street, its
town or postcode if wanted ("12 rue de la Gare Molsheim", "12 bis rue de la gare
67120", "3b, avenue Foch"). The streets whose words start with the query's, the
nearest to the map's centre first (a "Rue de la Gare" in every town), then that number
on them, the suffix typed first."""

import re
from dataclasses import dataclass
from typing import Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .matching import plain, table_exists

# A number, a suffix ("bis", "ter", "quater", or a letter on its own: "12b", "12 b"),
# then the street. A letter followed by others is the street's ("12 rue").
ADDRESS = re.compile(
    r"^(?P<number>\d{1,5})\s*(?P<suffix>bis|ter|quater|[a-z])?(?![a-z])[\s,]+(?P<street>.+)$"
)
# The most streets of a query's words looked at (the nearest), before their numbers.
STREETS_LOOKED_AT = 200
# A number with an ordinal's ending joined ("2e", "1er", "3eme"): a unit or a district
# ("2e REP", "3e arrondissement"), not an address (a suffix "e" is written apart).
ORDINAL = re.compile(r"^\d+(?:e|er|re|eme|ere)\b")
# A street's words need one this long: shorter ones give its index nothing to use
# (pg_trgm's trigrams), and every street is read ("93 56": 2.7 s).
MIN_WORD = 3

FOUND = """
    WITH street AS (
        SELECT id, name, town, postcodes, lon, lat
          FROM extra.address_street
         WHERE {all_words}
         ORDER BY point(lon, lat) <-> point(:lon, :lat)
         LIMIT :streets
    )
    SELECT a.number, a.suffix, s.name, s.town, split_part(s.postcodes, ' ', 1) AS postcode,
           a.lon, a.lat
      FROM street s JOIN extra.address a ON a.street = s.id AND a.number = :number
     ORDER BY coalesce(lower(a.suffix), '') = :suffix DESC,
              point(s.lon, s.lat) <-> point(:lon, :lat), a.suffix NULLS FIRST
     LIMIT :limit
"""


@dataclass(frozen=True)
class AddressQuery:
    number: int
    suffix: str  # lower case, "" if none
    words: list[str]  # the street's, town's, postcode's, lower case without accents


def parse(query: str) -> Optional[AddressQuery]:
    """The number, suffix and words of a query that reads as an address, else None."""
    asked = plain(query).strip()
    found = ADDRESS.match(asked)
    if not found or ORDINAL.match(asked):
        return None
    words = found["street"].replace(",", " ").split()
    if not any(len(word) >= MIN_WORD for word in words):
        return None
    return AddressQuery(int(found["number"]), found["suffix"] or "", words)


async def search_addresses(
    database: AsyncConnection, query: str, near: tuple[float, float], limit: Optional[int] = 10
) -> list[dict]:
    """Addresses the query names, the nearest `near` first."""
    asked = parse(query)
    if asked is None or not await table_exists(database, "extra.address_street"):
        return []
    params: dict = {
        "number": asked.number,
        "suffix": asked.suffix,
        "lon": near[0],
        "lat": near[1],
        "streets": STREETS_LOOKED_AT,
        "limit": limit,
    }
    for i, word in enumerate(asked.words):
        params[f"word{i}"] = r"\m" + re.escape(word)
    rows = await database.execute(text(FOUND.format(all_words=all_words(asked.words))), params)
    return [result(row._mapping) for row in rows]


def all_words(words: list[str]) -> str:
    """SQL: every word starts a word of the street's name, town or postcodes."""
    return " AND ".join(f"words ~ :word{i}" for i in range(len(words)))


def result(row) -> dict:
    """A result in the shape the others have (features.py): "12 bis Rue de la Gare",
    in "67120 Molsheim"."""
    number = " ".join(part for part in (str(row["number"]), row["suffix"]) if part)
    return {
        "type": "feature",
        "source": "extra",
        "kind": "address",
        "subtype": None,
        "name": f"{number} {row['name']}",
        "local_name": None,
        "operator": None,
        "town": f"{row['postcode']} {row['town']}",
        "geometry": {"type": "Point", "coordinates": [row["lon"], row["lat"]]},
        "match_rank": 0,
    }
