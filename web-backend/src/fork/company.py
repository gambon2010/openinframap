"""Fork: a company's card (the frontend's modules/details/company.ts): the people and
companies running it (INPI's national business register: scripts/extradata/inpi_rne.py;
docs/plans/archive/company-officers.md).

    /company/{siren}/officers    its current officers, people first, each with their
        role, since when and their month and year of birth (a person), or its head
        office's search result (a company, so its card opens from this one; none when
        it's foreign or not in SIRENE). An empty list without the officers' data.
"""

from typing import Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from .. import Request, get_db
from .kept_answers import kept_a_moment
from .people import person_name
from .search.companies import COLUMNS, numbers_between
from .search.companies import result as company_result
from .search.matching import table_exists

OFFICERS = """
    SELECT o.role, r.label AS role_label, o.since, p.last_name, p.used_name, p.first_names,
           p.born, p.id AS person, p.companies, o.officer_siren, o.officer_name
      FROM extra.company_officer o
      LEFT JOIN extra.person p ON p.id = o.person
      LEFT JOIN extra.officer_role r ON r.code = o.role
     WHERE o.siren = :siren
     ORDER BY p.id IS NULL, coalesce(p.used_name, p.last_name, o.officer_name), p.first_names
"""
HEAD_OFFICE = (
    COLUMNS.format(match_rank="0")
    + """
     WHERE c.siret BETWEEN :first AND :last AND c.head_office
     LIMIT 1
"""
)


@kept_a_moment
async def company_officers(request: Request) -> Response:
    """A company's officers (the module's docstring)."""
    database = get_db(request)
    siren = request.path_params["siren"]
    if not await table_exists(database, "extra.person"):
        return JSONResponse([])
    rows = await database.execute(text(OFFICERS), {"siren": siren})
    officers = []
    for row in rows:
        mandate = row._mapping
        head_office = await head_office_of(database, mandate["officer_siren"])
        officers.append(officer(mandate, head_office))
    return JSONResponse(officers)


async def head_office_of(database: AsyncConnection, siren: Optional[int]) -> Optional[dict]:
    """A company's head office as the search finds it (search/companies.py), none
    when it has no SIREN (foreign) or SIRENE hasn't it."""
    if siren is None:
        return None
    rows = await database.execute(text(HEAD_OFFICE), numbers_between(str(siren).zfill(9)))
    row = rows.first()
    if row is None:
        return None
    found = company_result(row._mapping)
    del found["match_rank"]
    return found


def officer(mandate, head_office: Optional[dict]) -> dict:
    """An officer as the card lists it (the frontend's CompanyOfficer)."""
    if mandate["last_name"]:
        name = person_name(mandate["last_name"], mandate["used_name"], mandate["first_names"])
    else:
        name = mandate["officer_name"] or f"SIREN {mandate['officer_siren']}"
    return {
        "name": name,
        "role": mandate["role_label"],
        "role_code": mandate["role"],
        "since": mandate["since"].isoformat() if mandate["since"] else None,
        "born": mandate["born"],
        # Opens their card (directory/people_pages.py); as text, too long for JavaScript.
        "person": str(mandate["person"]) if mandate["person"] is not None else None,
        "companies": mandate["companies"],
        "head_office": head_office,
    }


routes = [Route("/company/{siren:int}/officers", endpoint=company_officers)]
