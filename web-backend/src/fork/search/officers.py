"""Fork: the search for people (people.py): the people running France's companies
(INPI's national business register: scripts/extradata/inpi_rne.py), by name, with their
home town or their company's head office's when given: "jean martin molsheim". A result
per person (extra.person), the one living nearest to the map's centre first, with the
companies they run; people whose companies are all closed left out when asked."""

import re
from typing import Any, Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .companies import MIN_LETTERS, MIN_PREFIX
from .companies import result as company_result
from .matching import plain, table_exists
from .results import feature_result

# A name more common than this isn't searched: each person's match is ranked ("martin":
# 55,000 people). A first name alone ("jean": 800,000) needs a last name.
MAX_PEOPLE = 100_000
# A name more common than this is only looked for by home town, not by company's: each
# person's companies would be looked up.
MAX_COMPANY_TOWNS = 10_000
# The companies listed with a person, open ones first (some people run thousands).
MAX_COMPANIES = 10

# A name's words, as the query's are read (readings), and whether they are exactly the
# query's, in any order.
NAME_WORDS = "string_to_array(trim(regexp_replace(lower(unaccent({})), '[^a-z]+', ' ', 'g')), ' ')"
SAME_WORDS = f"({NAME_WORDS} <@ CAST(:words AS text[]) AND {NAME_WORDS} @> CAST(:words AS text[]))"
# An officer as people write them: the first of their first names, the last name they use.
USUAL_NAME = "concat_ws(' ', split_part(p.first_names, ' ', 1), coalesce(p.used_name, p.last_name))"

# The head office of a mandate's company (SIRENE: a SIRET is the SIREN and five digits).
# LIMIT 1 has it looked up by number: without, the planner reads all the companies.
HEAD_OFFICE = """LATERAL (
              SELECT * FROM extra.company c
               WHERE c.siret BETWEEN o.siren::bigint * 100000 AND o.siren::bigint * 100000 + 99999
                 AND c.head_office
               LIMIT 1
          )"""
# The town hall of a person's commune: Paris, Lyon and Marseille have one for all their
# arrondissements.
TOWN_HALL = """t.commune = CASE WHEN p.home_commune LIKE '751%' THEN '75056'
                                  WHEN p.home_commune LIKE '6938%' THEN '69123'
                                  WHEN p.home_commune LIKE '132%' THEN '13055'
                                  ELSE p.home_commune END"""
# The people the name matches (no more than MAX_PEOPLE + 1: more is too common), in order.
# Match ranks: 0 the query is the person's usual name, 1 their last name and first first
# name are both words of it, 3 otherwise. Their companies are looked up in that order,
# until there are enough people (OFFSET 0: the planner would look them all up first).
BY_NAME = f"""
    WITH named AS MATERIALIZED (
        SELECT * FROM extra.person p
         WHERE extra.officer_words(p.last_name, p.used_name, p.first_names) @@ to_tsquery('simple', :name)
         LIMIT :max_people + 1
    ), ranked AS (
        SELECT p.*, point(t.lon, t.lat) <-> point(:lon, :lat) AS distance,
               CASE WHEN {SAME_WORDS.format(USUAL_NAME, USUAL_NAME)} THEN 0
                    WHEN lower(unaccent(coalesce(p.used_name, p.last_name))) = ANY(:words)
                     AND lower(unaccent(split_part(p.first_names, ' ', 1))) = ANY(:words)
                    THEN 1 ELSE 3 END AS match_rank
          FROM named p LEFT JOIN search_town_hall t ON {TOWN_HALL}
         WHERE (SELECT count(*) FROM named) <= :max_people
           AND (:town = '' OR lower(unaccent(p.home_town)) LIKE :town OR p.home_postcode LIKE :town
                OR ((SELECT count(*) FROM named) <= :max_company_towns AND EXISTS (
                    SELECT 1 FROM extra.company_officer o
                      JOIN {HEAD_OFFICE} c ON true
                     WHERE o.person = p.id
                       AND (lower(unaccent(c.town)) LIKE :town OR c.postcode LIKE :town))))
         ORDER BY match_rank, distance, p.id
        OFFSET 0
    )
    SELECT * FROM ranked r
     WHERE EXISTS (
         SELECT 1 FROM extra.company_officer o JOIN {HEAD_OFFICE} c ON true
          WHERE o.person = r.id AND (:closed OR c.closed IS NULL))
     ORDER BY r.match_rank, r.distance, r.id
     LIMIT :limit
"""
# The companies these people run, at their head offices, as the companies' search has them.
COMPANIES = f"""
    SELECT p.id AS person, p.companies_count, c.*
      FROM (SELECT person AS id, count(DISTINCT siren) AS companies_count
              FROM extra.company_officer WHERE person = ANY(:people) GROUP BY person) p
      JOIN LATERAL (
          SELECT r.label AS role_label, a.label AS activity_label, 0 AS match_rank, company.*
            FROM extra.company_officer o
            JOIN {HEAD_OFFICE} company ON true
            LEFT JOIN extra.activity a ON a.code = company.activity
            LEFT JOIN extra.officer_role r ON r.code = o.role
           WHERE o.person = p.id
           ORDER BY company.closed DESC NULLS FIRST, company.opened DESC NULLS LAST, company.siret
           LIMIT :max_companies
      ) c ON true
"""


async def search_officers(
    database: AsyncConnection,
    query: str,
    near: tuple[float, float],
    limit: Optional[int] = 10,
    *,
    closed: bool = True,
) -> list[dict]:
    """The people the query names, each way it reads (readings), the nearest `near`
    first; those with no open company too unless `closed` is False."""
    if not await table_exists(database, "extra.person"):
        return []
    if not await table_exists(database, "search_town_hall"):
        return []
    limits = {"limit": limit, "max_people": MAX_PEOPLE, "max_company_towns": MAX_COMPANY_TOWNS}
    found: dict[int, Any] = {}
    for reading in readings(query):
        params = {**reading, **limits, "lon": near[0], "lat": near[1], "closed": closed}
        for row in await database.execute(text(BY_NAME), params):
            found.setdefault(row.id, row._mapping)
    companies = await companies_of(database, list(found))
    return [result(person, companies[number]) for number, person in found.items()]


async def companies_of(database: AsyncConnection, people: list[int]) -> dict[int, list]:
    """Each person's companies (COMPANIES' rows), open ones first."""
    companies: dict[int, list] = {person: [] for person in people}
    params = {"people": people, "max_companies": MAX_COMPANIES}
    for row in await database.execute(text(COMPANIES), params):
        companies[row.person].append(row._mapping)
    return companies


def readings(query: str) -> list[dict]:
    """The ways a query reads as a name and a town: all its words the name (the last one
    still being typed: a prefix), the last word the town, the first word the town. Each
    with the name's full-text query, the town's pattern ("" for none) and the words (for
    the match rank); none whose name or town is too short to search."""
    words = re.findall(r"\w+", plain(query).strip())
    if not words:
        return []
    found = [name_and_town(words, None)]
    if len(words) == 1 and found[0] is not None:
        # "martin" whole too: with the names it starts ("martinez"...) it's too common.
        found.append({**found[0], "name": words[0]})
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


def result(person, companies: list) -> dict:
    """A result in the shape the others have (results.py): the person (their number,
    the same after another import), at their first company's head office, with the
    companies they run and their role in each."""
    run = [{"role": row["role_label"], "head_office": head_office(row)} for row in companies]
    return feature_result(
        source="extra",
        kind="officer",
        name=person_name(person["last_name"], person["used_name"], person["first_names"]),
        town=person["home_town"],
        geometry=run[0]["head_office"]["geometry"],
        officer={
            # As text: JavaScript's numbers can't hold 64 bits exactly.
            "person": str(person["id"]),
            "born": person["born"],
            "companies_count": companies[0]["companies_count"],
            "companies": run,
        },
        match_rank=person["match_rank"],
    )


def head_office(row) -> dict:
    """A company's head office as the search finds it, so its card opens from it."""
    found = company_result(row)
    del found["match_rank"]
    return found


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
