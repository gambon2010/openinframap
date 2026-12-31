"""Fork: elected officials' cards (the frontend's modules/details/council.ts and
elected.ts), from the Interior's register of elected officials and the 2026 municipal
election (scripts/extradata/elected.py, elected_lists.py;
docs/plans/archive/elected-officials.md).

    /elected/council?lon=&lat=   the council of the commune at that point (Paris,
        Lyon and Marseille whole): its lists that won seats (name, label, share of the
        votes, seats) and its members, the mayor first, the deputy mayors in order,
        then the others, a line per person (their offices together); null outside
        France's communes or without the data.
    /elected/person/{person}     a person's mandates (the key the search and the
        council give: extra.elected_number), their commune's first; null if unknown.

Only the year of birth leaves the database.
"""

from typing import Optional

from sqlalchemy import text
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from .. import Request, get_db
from .kept_answers import kept_a_moment
from .people import person_name, person_number
from .search.matching import table_exists

# A commune's council: its mayor, its deputy mayors in order ("1er adjoint au Maire"),
# then the others.
OFFICE_RANK = """CASE WHEN m.office = 'Maire' THEN 0
                      WHEN m.office ILIKE '%adjoint au maire' THEN 1 ELSE 2 END"""
OFFICE_NUMBER = "substring(m.office FROM '^[0-9]+')::integer"
COMMUNE_AT = """
    SELECT code, name FROM extra.commune
     WHERE NOT extra.is_arrondissement(code)
       AND ST_Intersects(geometry, ST_Transform(ST_SetSRID(ST_MakePoint(:lon, :lat), 4326), 3857))
     LIMIT 1
"""
# The seats are its councillors now (one who left replaced by the next on the list).
COUNCIL_LISTS = """
    SELECT m.list_name, m.label, l.label AS label_text, max(m.list_votes_pct) AS list_votes_pct,
           count(*) AS seats, min(m.elected_round) AS elected_round
      FROM extra.elected_mandate m LEFT JOIN extra.political_label l ON l.code = m.label
     WHERE m.commune = :code AND m.kind = 'cm' AND m.list_name IS NOT NULL
       AND m.office IS DISTINCT FROM 'Maire délégué'
     GROUP BY m.list_name, m.label, l.label
     ORDER BY seats DESC, m.list_name
"""
# A line per person: a mayor who is also a merged former commune's "maire délégué" has
# a mandate for each.
COUNCIL_MEMBERS = f"""
    SELECT extra.elected_number(m.last_name, m.first_name, m.born) AS person,
           m.last_name, m.first_name, m.born, max(m.list_name) AS list_name,
           array_agg(m.office ORDER BY {OFFICE_RANK}, m.office) FILTER (WHERE m.office IS NOT NULL) AS offices
      FROM extra.elected_mandate m
     WHERE m.commune = :code AND m.kind = 'cm'
     GROUP BY 1, m.last_name, m.first_name, m.born
     ORDER BY min({OFFICE_RANK}), min({OFFICE_NUMBER}) NULLS LAST, m.last_name, m.first_name
"""
# What a mandate is for; a constituency's or a canton's name says little without its
# département ("1ère circonscription, Cher").
AREA_NAME = """CASE m.kind WHEN 'dep' THEN concat_ws(', ', lower(m.area_name), d.name)
                           WHEN 'cd' THEN concat_ws(', ', m.area_name, d.name)
                           ELSE m.area_name END"""
AREA_DEPARTEMENT = "LEFT JOIN extra.departement d ON d.code = left(m.area_code, 2)"
PERSON_MANDATES = f"""
    SELECT m.kind, m.office, {AREA_NAME} AS area_name, m.area_code, t.name AS town,
           m.mandate_since, m.office_since, m.label, l.label AS label_text, m.list_name,
           m.list_votes_pct, m.elected_round, m.last_name, m.first_name, m.born, m.profession
      FROM extra.elected_mandate m
      LEFT JOIN search_town_hall t ON t.commune = m.commune
      LEFT JOIN extra.political_label l ON l.code = m.label
      {AREA_DEPARTEMENT}
     WHERE extra.elected_number(m.last_name, m.first_name, m.born) = :person
"""
# A person's mandates in this order: their commune's, then the wider ones (the
# register's files).
KIND_ORDER = ["cm", "ca", "epci", "cd", "cr", "ma", "dep", "sen", "rpe", "consfde", "afe"]


@kept_a_moment
async def council(request: Request) -> Response:
    """The council of the commune at a point (the module's docstring)."""
    database = get_db(request)
    try:
        lon, lat = float(request.query_params["lon"]), float(request.query_params["lat"])
    except (KeyError, ValueError):
        raise HTTPException(400, "lon and lat expected")
    if not await table_exists(database, "extra.elected_mandate"):
        return JSONResponse(None)
    commune = (await database.execute(text(COMMUNE_AT), {"lon": lon, "lat": lat})).first()
    if commune is None:
        return JSONResponse(None)
    code = {"code": commune.code}
    lists = await database.execute(text(COUNCIL_LISTS), code)
    members = await database.execute(text(COUNCIL_MEMBERS), code)
    return JSONResponse(
        {
            "commune": {"code": commune.code, "name": commune.name},
            "lists": [council_list(row._mapping) for row in lists],
            "members": [council_member(row._mapping) for row in members],
        }
    )


@kept_a_moment
async def person(request: Request) -> Response:
    """A person's mandates (the module's docstring)."""
    database = get_db(request)
    number = person_number(request.path_params["person"])
    if number is None or not await table_exists(database, "extra.elected_mandate"):
        return JSONResponse(None)
    rows = await database.execute(text(PERSON_MANDATES), {"person": number})
    return JSONResponse(person_card([row._mapping for row in rows]))


def council_list(row) -> dict:
    """A list that won seats, as a commune's card shows it."""
    return {
        "name": row["list_name"],
        "label": row["label_text"],
        "label_code": row["label"],
        "votes_pct": row["list_votes_pct"],
        "seats": row["seats"],
        "round": row["elected_round"],
    }


def council_member(row) -> dict:
    """A council's member: their number (as text: too long for JavaScript's numbers),
    which opens their card, name, offices, list, year of birth."""
    return {
        "person": str(row["person"]),
        "name": person_name(row["last_name"], None, row["first_name"]),
        "offices": row["offices"] or [],
        "list_name": row["list_name"],
        "born": year(row["born"]),
    }


def person_card(rows: list) -> Optional[dict]:
    """A person's card: their name, year of birth, profession and mandates (their
    commune's first, KIND_ORDER); None without mandates."""
    if not rows:
        return None
    first = rows[0]
    ordered = sorted(rows, key=lambda row: KIND_ORDER.index(row["kind"]))
    return {
        "name": person_name(first["last_name"], None, first["first_name"]),
        "born": year(first["born"]),
        "profession": first["profession"],
        "mandates": [mandate(row) for row in ordered],
    }


def mandate(row) -> dict:
    """A mandate on a person's card: what, where, since when (its office's start, else
    the mandate's), the list it was won on."""
    since = row["office_since"] or row["mandate_since"]
    return {
        "kind": row["kind"],
        "office": row["office"],
        "area": row["area_name"],
        "area_code": row["area_code"],
        "town": row["town"],
        "since": since.isoformat() if since else None,
        "list": mandate_list(row),
    }


def mandate_list(row) -> Optional[dict]:
    """The list a mandate was won on, if known."""
    if row["list_name"] is None:
        return None
    return {
        "name": row["list_name"],
        "label": row["label_text"],
        "label_code": row["label"],
        "votes_pct": row["list_votes_pct"],
        "round": row["elected_round"],
    }


def year(born) -> Optional[str]:
    """Only the year of a date of birth ("1965")."""
    return str(born.year) if born else None


routes = [
    Route("/elected/council", endpoint=council),
    Route("/elected/person/{person}", endpoint=person),
]
