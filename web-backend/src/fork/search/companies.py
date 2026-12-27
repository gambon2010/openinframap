"""Fork: the search box (search/__init__.py): France's companies' establishments (INSEE's
SIRENE: scripts/extradata/sirene.py), open and closed: by SIRET (14 digits, one
establishment) or SIREN (9 digits, the company's), else by words of their name, their
company's, town or postcode ("boulangerie paul molsheim"), the nearest to the map's
centre first. Closed ones are left out when asked (Settings → Search); ranking.py puts
them after the open ones."""

import re
from typing import Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .matching import plain, table_exists
from .results import feature_result, point

SIRET = re.compile(r"^\d{14}$")
SIREN = re.compile(r"^\d{9}$")
# A SIRET is its company's SIREN and a five-digit establishment number.
ESTABLISHMENTS_PER_COMPANY = 100_000
# The fewest letters a query by words needs: fewer match millions.
MIN_LETTERS = 3
# The fewest letters the last word needs to be matched as the start of a word: a
# shorter one ("56", "la") is a whole word. Earlier words are whole words always:
# two prefixes together ("sar 750") took over a minute (each expands to millions).
MIN_PREFIX = 3

COLUMNS = """
    SELECT c.siret, c.name, c.legal_name, c.activity, a.label AS activity_label, c.address,
           c.postcode, c.town, c.opened, c.closed, c.head_office, c.workforce, c.lon, c.lat, c.rough,
           {match_rank} AS match_rank
      FROM extra.company c LEFT JOIN extra.activity a ON a.code = c.activity
"""
BY_NUMBER = (
    COLUMNS.format(match_rank="0")
    + """
     WHERE c.siret BETWEEN :first AND :last AND (:closed OR c.closed IS NULL)
     ORDER BY c.closed NULLS FIRST, c.siret
     LIMIT :limit
"""
)
# Match ranks as the others' (0 exact name, 1 starts with the query, 2 a word does,
# 3 the words are in the name, company and town together).
BY_WORDS = (
    COLUMNS.format(
        match_rank="""CASE WHEN lower(unaccent(c.name)) = :exact THEN 0
                           WHEN lower(unaccent(c.name)) LIKE :start THEN 1
                           WHEN lower(unaccent(c.name)) ~ :word THEN 2
                           ELSE 3 END"""
    )
    + """
     WHERE extra.company_words(c.name, c.legal_name, c.town, c.postcode) @@ to_tsquery('simple', :words)
       -- One of the words is a name's: the town's alone matches every company there.
       AND extra.company_name_words(c.name, c.legal_name) @@ to_tsquery('simple', :any_word)
       AND (:closed OR c.closed IS NULL)
     ORDER BY point(c.lon, c.lat) <-> point(:lon, :lat)
     LIMIT :limit
"""
)


async def search_companies(
    database: AsyncConnection,
    query: str,
    near: tuple[float, float],
    limit: Optional[int] = 10,
    *,
    closed: bool = True,
) -> list[dict]:
    """Establishments the query names, the nearest `near` first; closed ones too unless
    `closed` is False."""
    if not await table_exists(database, "extra.company"):
        return []
    number = query.strip()
    if SIRET.match(number) or SIREN.match(number):
        sql, params = BY_NUMBER, numbers_between(number)
    else:
        words = query_words(query)
        if words is None:
            return []
        sql, params = BY_WORDS, {**words, "lon": near[0], "lat": near[1]}
    rows = await database.execute(text(sql), {**params, "closed": closed, "limit": limit})
    return [result(row._mapping) for row in rows]


def numbers_between(number: str) -> dict:
    """The SIRETs a SIRET or a SIREN covers (one, or all its company's)."""
    if len(number) == 14:
        return {"first": int(number), "last": int(number)}
    first = int(number) * ESTABLISHMENTS_PER_COMPANY
    return {"first": first, "last": first + ESTABLISHMENTS_PER_COMPANY - 1}


def query_words(query: str) -> Optional[dict]:
    """The full-text queries (the words whole, the last one still being typed a prefix:
    all of them, "boulangerie & paul & mols:*", and one of them, for the names) and the
    name's match patterns; None for a query too short to search."""
    plain_query = plain(query).strip()
    words = re.findall(r"\w+", plain_query)
    if sum(len(word) for word in words) < MIN_LETTERS:
        return None
    *whole, last = words
    typed = f"{last}:*" if len(last) >= MIN_PREFIX else last
    return {
        "words": " & ".join([*whole, typed]),
        "any_word": " | ".join([*whole, typed]),
        "exact": plain_query,
        "start": f"{plain_query}%",
        "word": r"\m" + re.escape(plain_query),
    }


def result(row) -> dict:
    """A result in the shape the others have (results.py), with its card's details."""
    return feature_result(
        source="extra",
        kind="company",
        subtype=row["activity_label"],
        name=row["name"],
        town=row["town"],
        geometry=point(row["lon"], row["lat"]),
        company=company_details(row),
        match_rank=row["match_rank"],
    )


def company_details(row) -> dict:
    """What its card shows (the frontend's CompanyDetails)."""
    return {
        "siret": str(row["siret"]).zfill(14),
        "legal_name": row["legal_name"],
        "activity": row["activity"],
        "address": " ".join(part for part in (row["address"], row["postcode"], row["town"]) if part) or None,
        "opened": row["opened"].isoformat() if row["opened"] else None,
        "closed": row["closed"].isoformat() if row["closed"] else None,
        "head_office": row["head_office"],
        "workforce": row["workforce"],
        # INSEE only knows its commune: it can be kilometres from there.
        "rough": bool(row["rough"]),
    }
