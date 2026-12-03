"""Fork: the search for people (people.py): the people running France's companies
(INPI's national business register: scripts/extradata/inpi_rne.py), by name, with the
town of the company's head office when given: "jean martin molsheim" finds Jean MARTIN,
gérant of a company in Molsheim. A result per mandate, placed at the company's head
office, the nearest to the map's centre first; closed companies' left out when asked."""

import re
from typing import Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .companies import MIN_LETTERS, MIN_PREFIX, company_details
from .matching import plain, table_exists
from .results import feature_result, point

# A name more common than this isn't searched: its mandates are each looked up at their
# head office to sort them by distance ("jean martin": 5,600, 0.1 s; "martin" alone:
# 100,000, 11 s). A last name needs a first name, unless it's a rare one.
MAX_MANDATES = 20_000

# A name's words, as the query's are read (readings), and whether they are exactly the
# query's, in any order.
NAME_WORDS = "string_to_array(trim(regexp_replace(lower(unaccent({})), '[^a-z]+', ' ', 'g')), ' ')"
SAME_WORDS = f"({NAME_WORDS} <@ CAST(:words AS text[]) AND {NAME_WORDS} @> CAST(:words AS text[]))"
# An officer as people write them: the first of their first names, the last name they use.
USUAL_NAME = "concat_ws(' ', split_part(o.first_names, ' ', 1), coalesce(o.used_name, o.last_name))"

# Each mandate the name matches (no more than MAX_MANDATES + 1: more is too common),
# at its company's head office (SIRENE: a SIRET is the SIREN and five digits).
# Match ranks: 0 the query is the person's usual name, 1 their last name and first
# first name are both words of it, 3 otherwise.
BY_NAME = f"""
    WITH mandate AS (
        SELECT * FROM extra.company_officer o
         WHERE extra.officer_words(o.last_name, o.used_name, o.first_names) @@ to_tsquery('simple', :name)
         LIMIT :max_mandates + 1
    )
    SELECT o.last_name, o.used_name, o.first_names, o.born, r.label AS role_label,
           c.siret, c.name, c.legal_name, c.activity, a.label AS activity_label, c.address,
           c.postcode, c.town, c.opened, c.closed, c.head_office, c.workforce, c.lon, c.lat,
           CASE WHEN {SAME_WORDS.format(USUAL_NAME, USUAL_NAME)} THEN 0
                WHEN lower(unaccent(coalesce(o.used_name, o.last_name))) = ANY(:words)
                 AND lower(unaccent(split_part(o.first_names, ' ', 1))) = ANY(:words)
                THEN 1 ELSE 3 END AS match_rank
      FROM mandate o
      JOIN LATERAL (
          SELECT * FROM extra.company c
           WHERE c.siret BETWEEN o.siren::bigint * 100000 AND o.siren::bigint * 100000 + 99999
             AND c.head_office
           LIMIT 1
      ) c ON true
      LEFT JOIN extra.activity a ON a.code = c.activity
      LEFT JOIN extra.officer_role r ON r.code = o.role
     WHERE (SELECT count(*) FROM mandate) <= :max_mandates
       AND (:town = '' OR lower(unaccent(c.town)) LIKE :town OR c.postcode LIKE :town)
       AND (:closed OR c.closed IS NULL)
     ORDER BY match_rank, point(c.lon, c.lat) <-> point(:lon, :lat)
     LIMIT :limit
"""


async def search_officers(
    database: AsyncConnection,
    query: str,
    near: tuple[float, float],
    limit: Optional[int] = 10,
    *,
    closed: bool = True,
) -> list[dict]:
    """The mandates of the people the query names, each way it reads (readings), the
    nearest `near` first; closed companies' too unless `closed` is False."""
    if not await table_exists(database, "extra.company_officer"):
        return []
    found: dict[tuple, dict] = {}
    for reading in readings(query):
        params = {**reading, "lon": near[0], "lat": near[1], "closed": closed, "limit": limit}
        rows = await database.execute(text(BY_NAME), {**params, "max_mandates": MAX_MANDATES})
        for row in rows:
            mandate = result(row._mapping)
            found.setdefault(mandate_key(mandate), mandate)
    return list(found.values())


def readings(query: str) -> list[dict]:
    """The ways a query reads as a name and a town: all its words the name (the last one
    still being typed: a prefix), the last word the town, the first word the town. Each
    with the name's full-text query, the town's pattern ("" for none) and the words (for
    the match rank); none whose name or town is too short to search."""
    words = re.findall(r"\w+", plain(query).strip())
    if not words:
        return []
    found = [name_and_town(words, None)]
    if len(words) > 1:
        found += [name_and_town(words[:-1], words[-1]), name_and_town(words[1:], words[0])]
    return [reading for reading in found if reading is not None]


def name_and_town(name: list[str], town: Optional[str]) -> Optional[dict]:
    """A reading's query: the name's words whole but the last one when it's being typed
    (no town after it), the town a prefix; None when either is too short."""
    if sum(len(word) for word in name) < MIN_LETTERS:
        return None
    if town is not None and len(town) < MIN_PREFIX:
        return None
    *whole, last = name
    typed = f"{last}:*" if town is None and len(last) >= MIN_PREFIX else last
    return {
        "name": " & ".join([*whole, typed]),
        "town": f"{town}%" if town else "",
        "words": name,
    }


def mandate_key(mandate: dict) -> tuple:
    """A mandate found by two readings is one: the person, the role, the company."""
    return (mandate["name"], mandate["subtype"], mandate["company"]["siret"])


def result(row) -> dict:
    """A result in the shape the others have (results.py): the person, their role, the
    company's head office and its card's details."""
    return feature_result(
        source="extra",
        kind="officer",
        subtype=row["role_label"],
        name=person_name(row["last_name"], row["used_name"], row["first_names"]),
        town=row["town"],
        geometry=point(row["lon"], row["lat"]),
        company=company_details(row),
        officer={"company_name": row["name"], "activity": row["activity_label"], "born": row["born"]},
        match_rank=row["match_rank"],
    )


def person_name(last_name: str, used_name: Optional[str], first_names: Optional[str]) -> str:
    """A person as written: "Jean MARTIN", the first first name (the one used), the last
    name as registered;
    a used name (a married name...) first, the registered one after: "Marie DUPONT
    (DURAND)"."""
    last = f"{used_name} ({last_name})" if used_name else last_name
    if not first_names:
        return last
    first = first_names.split()[0].title()
    return f"{first} {last}"
