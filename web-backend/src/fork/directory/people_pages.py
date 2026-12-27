"""Fork: people found in the directory, as a list's lines, as cards and as a CSV file:
those running companies with the companies they run, the elected officials with their
offices."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..elected import AREA_DEPARTEMENT, AREA_NAME, OFFICE_NUMBER, OFFICE_RANK
from ..people import person_name
from ..search.companies import result as company_result
from ..search.results import feature_result, point
from .people_query import ELECTED_NUMBER

# The companies a person's line and their card have, the open ones first (some run
# thousands).
LINE_COMPANIES = 1
CARD_COMPANIES = 200
# About 10 metres, in degrees: the company a person is drawn at.
SAME_PLACE = 1e-4

# None: nowhere on the map.
type Place = tuple[float, float] | None

# The people of these numbers, the companies they run as the companies' search has them
# (their head offices), the one at the place where the person is drawn first.
PEOPLE = f"""
    SELECT p.id AS person, p.last_name, p.used_name, p.first_names, p.born, p.home_postcode,
           p.home_town, p.companies, c.*
      FROM unnest(CAST(:ids AS bigint[]), CAST(:lons AS real[]), CAST(:lats AS real[])) asked(id, lon, lat)
      JOIN extra.person p ON p.id = asked.id
      LEFT JOIN LATERAL (
          SELECT run.roles, a.label AS activity_label, company.*
            FROM (SELECT o.siren, string_agg(DISTINCT r.label, ', ') AS roles
                    FROM extra.company_officer o LEFT JOIN extra.officer_role r ON r.code = o.role
                   WHERE o.person = p.id GROUP BY o.siren) run
            JOIN LATERAL (
                -- LIMIT 1 has it looked up by number: without, all the companies are read.
                SELECT siret, name, legal_name, activity, address, postcode, town, opened, closed,
                       head_office, workforce, lon, lat, rough
                  FROM extra.company
                 WHERE siret BETWEEN run.siren::bigint * 100000 AND run.siren::bigint * 100000 + 99999
                   AND head_office
                 LIMIT 1
            ) company ON true
            LEFT JOIN extra.activity a ON a.code = company.activity
           ORDER BY abs(company.lon - asked.lon) + abs(company.lat - asked.lat) < {SAME_PLACE} DESC,
                    company.closed DESC NULLS FIRST, company.opened DESC NULLS LAST, company.siret
           LIMIT :companies
      ) c ON true
"""
# The elected officials of these numbers: the mandate asked for first, then their municipal
# one, by their office.
OFFICIALS = f"""
    SELECT {ELECTED_NUMBER} AS person, m.last_name, m.first_name, m.born, m.kind, m.office,
           {AREA_NAME} AS area_name, t.name AS town
      FROM extra.elected_mandate m
      LEFT JOIN search_town_hall t ON t.commune = m.commune
      {AREA_DEPARTEMENT}
     WHERE {ELECTED_NUMBER} = ANY(:ids)
     ORDER BY m.kind <> ALL(:offices), m.kind <> 'cm', {OFFICE_RANK}, {OFFICE_NUMBER} NULLS LAST
"""
# Where their main company is.
MAIN_PLACE = "SELECT lon, lat FROM extra.person WHERE id = :person"

FILE_HEADER = (
    "last_name",
    "used_name",
    "first_names",
    "born",
    "home_postcode",
    "home_town",
    "companies",
    "role",
    "company_siret",
    "company",
    "activity",
    "address",
    "lon",
    "lat",
)


async def people_results(
    database: AsyncConnection,
    ids: Sequence[int],
    places: Sequence[Place],
    *,
    companies: int = LINE_COMPANIES,
    offices: Sequence[str] = (),
) -> list[dict]:
    """The people of these numbers, in their order, each where they're drawn."""
    at = dict(zip(ids, places))
    found = await managers(database, at, companies)
    for number, row in (await official_rows(database, ids, offices)).items():
        found[number] = official(row, at[number])
    return [found[one] for one in ids if one in found]


async def managers(database: AsyncConnection, at: dict[int, Place], companies: int) -> dict[int, dict]:
    """The people running companies among them, by their number."""
    found: dict[int, dict] = {}
    for row in await manager_rows(database, at, companies):
        if row["person"] not in found:
            found[row["person"]] = manager(row, at[row["person"]])
        if row["siret"] is not None:
            run = {"role": row["roles"], "head_office": head_office(row)}
            found[row["person"]]["officer"]["companies"].append(run)
    return found


async def manager_rows(database: AsyncConnection, at: dict[int, Place], companies: int) -> list:
    values = {
        "ids": list(at),
        "lons": [place and place[0] for place in at.values()],
        "lats": [place and place[1] for place in at.values()],
        "companies": companies,
    }
    return [row._mapping for row in await database.execute(text(PEOPLE), values)]


def manager(row, place: Place) -> dict:
    """A person running companies (the frontend's PersonDetails), theirs to be added."""
    return listed(
        kind="officer",
        name=person_name(row["last_name"], row["used_name"], row["first_names"]),
        town=row["home_town"],
        geometry=point(*place) if place else None,
        officer={
            # As text: JavaScript's numbers can't hold 64 bits exactly.
            "person": str(row["person"]),
            "born": row["born"],
            "companies_count": row["companies"],
            "companies": [],
        },
    )


def head_office(row) -> dict:
    """A company's head office as the search finds it, so its card opens from it."""
    found = company_result({**row, "match_rank": 0})
    del found["match_rank"]
    return found


async def official_rows(database: AsyncConnection, ids: Sequence[int], offices: Sequence[str]) -> dict:
    """The elected officials among these numbers: each one's first mandate, of these offices
    if there's one."""
    found: dict = {}
    for row in await database.execute(text(OFFICIALS), {"ids": list(ids), "offices": list(offices)}):
        found.setdefault(row.person, row._mapping)
    return found


def official(row, place: Place) -> dict:
    """An elected official, the year they were born only."""
    return listed(
        kind="elected",
        subtype=row["office"],
        name=person_name(row["last_name"], None, row["first_name"]),
        town=row["town"],
        geometry=point(*place) if place else None,
        elected={
            "person": str(row["person"]),
            "kind": row["kind"],
            "area": row["area_name"],
            "born": str(row["born"].year) if row["born"] else None,
        },
    )


def listed(**values: Any) -> dict:
    """A result in the search box's shape, without its rank."""
    found = feature_result(source="extra", match_rank=0, **values)
    del found["match_rank"]
    return found


async def person_card(database: AsyncConnection, number: int) -> dict | None:
    """A person running companies with all of them (CARD_COMPANIES at most); None when
    there's no such person."""
    row = (await database.execute(text(MAIN_PLACE), {"person": number})).first()
    if row is None:
        return None
    place = (row.lon, row.lat) if row.lon is not None else None
    [found] = await people_results(database, [number], [place], companies=CARD_COMPANIES)
    return found


async def file_lines(
    database: AsyncConnection, ids: Sequence[int], places: Sequence[Place], offices: Sequence[str]
) -> list[tuple]:
    """Their lines in a CSV file (FILE_HEADER)."""
    at = dict(zip(ids, places))
    lines = {row["person"]: manager_line(row) for row in await manager_rows(database, at, LINE_COMPANIES)}
    for number, row in (await official_rows(database, ids, offices)).items():
        lines[number] = official_line(row)
    return [(*lines[one], *(at[one] or (None, None))) for one in ids if one in lines]


def manager_line(row) -> tuple:
    person = [row[column] for column in ("last_name", "used_name", "first_names", "born")]
    home = [row["home_postcode"], row["home_town"], row["companies"]]
    if row["siret"] is None:
        return (*person, *home, None, None, None, None, None)
    address = " ".join(part for part in (row["address"], row["postcode"], row["town"]) if part)
    siret = str(row["siret"]).zfill(14)
    return (*person, *home, row["roles"], siret, row["name"], row["activity_label"], address)


def official_line(row) -> tuple:
    born = row["born"] and str(row["born"].year)
    role = row["office"] or row["kind"]
    person = (row["last_name"], None, row["first_name"], born)
    return (*person, None, None, None, role, None, None, None, row["area_name"])
