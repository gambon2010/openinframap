"""Fork: the search box (search/__init__.py): France's elected officials (the Ministry of
the Interior's register: scripts/extradata/elected.py; their lists: elected_lists.py),
by office and commune ("maire de molsheim", "adjoints la rochelle", "conseil municipal
67300"), else by name, with their commune's name when given ("laurent furst", "furst
molsheim"). A result per mandate, at its commune's town hall (search_town_hall,
schema/fork/search-places.sql). Only a commune's mandates (municipal, district and
community councillors): the cantons and constituencies the others are for aren't on
the map yet (docs/plans/archive/elected-officials.md)."""

import re
from typing import Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .communes import INSEE_CODE
from .companies import MIN_PREFIX
from .matching import plain, table_exists
from .officers import MAX_MANDATES, person_name, readings
from .results import feature_result, point

# The offices a query's first word asks for, as a condition on the mandate.
MAYOR = "m.office = 'Maire'"
DEPUTY_MAYORS = "m.office ILIKE '%adjoint au maire'"
COUNCIL = "TRUE"
OFFICES = {
    **dict.fromkeys(["maire", "maires"], MAYOR),
    **dict.fromkeys(["adjoint", "adjoints", "adjointe", "adjointes"], DEPUTY_MAYORS),
    **dict.fromkeys(
        [
            "conseil",
            "conseiller",
            "conseillers",
            "conseillere",
            "conseilleres",
            "elu",
            "elus",
            "elue",
            "elues",
        ],
        COUNCIL,
    ),
}
# Words between the office and the commune, left out: "adjoints au maire de", "conseil
# municipal du".
LINKING_WORDS = {
    "au",
    "aux",
    "maire",
    "municipal",
    "municipaux",
    "municipale",
    "municipales",
    "de",
    "du",
    "des",
    "d",
}
# A commune's article, left out as oim_commune_key does ("la rochelle": "rochelle").
ARTICLE = re.compile(r"^(le|la|les|l) ")

# A commune's council: its mayor, its deputy mayors in order ("1er adjoint au Maire"),
# then the others by name (also elected.py's, a commune's card).
OFFICE_RANK = """CASE WHEN m.office = 'Maire' THEN 0
                      WHEN m.office ILIKE '%adjoint au maire' THEN 1 ELSE 2 END"""
OFFICE_NUMBER = "substring(m.office FROM '^[0-9]+')::integer"
COUNCIL_ORDER = f"{OFFICE_RANK}, {OFFICE_NUMBER} NULLS LAST, m.last_name, m.first_name"
MANDATE_COLUMNS = """m.kind, m.office, m.commune, m.area_name, m.last_name, m.first_name, m.born,
                     m.label, l.label AS label_text, m.list_name, m.list_votes_pct,
                     extra.elected_person(m.last_name, m.first_name, m.born) AS person"""
# The communes asked for (by name: 0 exact, 1 starting so; by INSEE code), their
# municipal councils' mandates the office asks for.
BY_OFFICE = f"""
    SELECT {MANDATE_COLUMNS}, t.name AS town, t.lon, t.lat, t.match_rank
      FROM (SELECT commune, name, lon, lat, CASE WHEN name_key = :place THEN 0 ELSE 1 END AS match_rank
              FROM search_town_hall
             WHERE (:code = '' AND name_key LIKE :place || '%') OR commune = upper(:code)) t
      JOIN extra.elected_mandate m ON m.commune = t.commune AND m.kind = 'cm'
      LEFT JOIN extra.political_label l ON l.code = m.label
     WHERE {{office}}
     ORDER BY t.match_rank, t.name, {COUNCIL_ORDER}
     LIMIT :limit
"""
# A name's words, as the query's are read (officers.py: readings).
NAME_WORDS = "string_to_array(trim(regexp_replace(lower(unaccent({})), '[^a-z]+', ' ', 'g')), ' ')"
# Each mandate of a commune the name matches (no more than MAX_MANDATES + 1: more is
# too common), as officers.py's. Match ranks as the others' (search/__init__.py): 0 the
# query is the person's names, 1 their last name and first first name are words of it,
# 3 otherwise.
BY_NAME = f"""
    WITH mandate AS (
        SELECT * FROM extra.elected_mandate m
         WHERE m.commune IS NOT NULL
           AND extra.officer_words(m.last_name, NULL, m.first_name) @@ to_tsquery('simple', :name)
         LIMIT :max_mandates + 1
    )
    SELECT {MANDATE_COLUMNS}, t.name AS town, t.lon, t.lat,
           CASE WHEN {NAME_WORDS.format("m.first_name || ' ' || m.last_name")} <@ CAST(:words AS text[])
                 AND {NAME_WORDS.format("m.first_name || ' ' || m.last_name")} @> CAST(:words AS text[])
                THEN 0
                WHEN {NAME_WORDS.format("m.last_name")} <@ CAST(:words AS text[])
                 AND lower(unaccent(split_part(replace(m.first_name, '-', ' '), ' ', 1))) = ANY(:words)
                THEN 1 ELSE 3 END AS match_rank
      FROM mandate m
      JOIN search_town_hall t ON t.commune = m.commune
      LEFT JOIN extra.political_label l ON l.code = m.label
     WHERE (SELECT count(*) FROM mandate) <= :max_mandates
       AND (:town = '' OR lower(unaccent(t.name)) LIKE :town)
     ORDER BY match_rank, point(t.lon, t.lat) <-> point(:lon, :lat)
     LIMIT :limit
"""


async def search_elected(
    database: AsyncConnection, query: str, near: tuple[float, float], limit: Optional[int] = 10
) -> list[dict]:
    """The mandates the query asks for: by office and commune when it reads so, else
    the people it names, the nearest `near` first."""
    if not await table_exists(database, "extra.elected_mandate"):
        return []
    if not await table_exists(database, "search_town_hall"):
        return []
    asked = office_query(query)
    if asked is not None:
        office, place = asked
        rows = await database.execute(text(BY_OFFICE.format(office=office)), {**place, "limit": limit})
        return [result(row._mapping) for row in rows]
    return await by_name(database, query, near, limit)


def office_query(query: str) -> Optional[tuple[str, dict]]:
    """An office and a commune, when the query reads so: the office's condition and the
    commune's name (as oim_commune_key writes it; "" for none) or INSEE code; None
    otherwise (no office word first, no commune after it, or too short a name)."""
    words = re.findall(r"\w+", plain(query))
    if not words or words[0] not in OFFICES:
        return None
    place = words[1:]
    while place and place[0] in LINKING_WORDS:
        place = place[1:]
    if len(place) == 1 and INSEE_CODE.match(place[0]):
        return OFFICES[words[0]], {"place": "", "code": place[0].upper()}
    name = ARTICLE.sub("", " ".join(place))
    if len(name) < MIN_PREFIX:
        return None
    return OFFICES[words[0]], {"place": name, "code": ""}


async def by_name(
    database: AsyncConnection, query: str, near: tuple[float, float], limit: Optional[int]
) -> list[dict]:
    """The mandates of the people the query names, each way it reads (officers.py's
    readings: the name alone, or with the commune's name last or first)."""
    found: dict[tuple, dict] = {}
    for reading in readings(query):
        params = {**reading, "lon": near[0], "lat": near[1], "limit": limit, "max_mandates": MAX_MANDATES}
        rows = await database.execute(text(BY_NAME), params)
        for row in rows:
            mandate = result(row._mapping)
            found.setdefault(mandate_key(mandate, row._mapping), mandate)
    return list(found.values())


def mandate_key(mandate: dict, row) -> tuple:
    """A mandate found by two readings is one: the person, the office, where."""
    return (mandate["name"], row["kind"], row["office"], row["commune"], row["area_name"])


def result(row) -> dict:
    """A result in the shape the others have (results.py): the person, their office,
    their town hall; what their line and card say (the year they were born only)."""
    born = row["born"]
    return feature_result(
        source="extra",
        kind="elected",
        subtype=row["office"],
        name=person_name(row["last_name"], None, row["first_name"]),
        town=row["town"],
        geometry=point(row["lon"], row["lat"]),
        elected={
            "person": row["person"],
            "kind": row["kind"],
            "area": row["area_name"],
            "label": row["label_text"],
            "label_code": row["label"],
            "list_name": row["list_name"],
            "list_votes_pct": row["list_votes_pct"],
            "born": str(born.year) if born else None,
        },
        match_rank=row["match_rank"],
    )
