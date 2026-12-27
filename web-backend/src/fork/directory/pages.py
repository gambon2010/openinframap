"""Fork: a directory search as a list: a page of it in the order asked, each result as
the search box has it, so its card opens the same way; and all of it as a CSV file."""

from __future__ import annotations

import csv
import io
from collections.abc import AsyncIterator, Iterable, Mapping
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..search.companies import COLUMNS as COMPANY_COLUMNS
from ..search.companies import result as company_result
from .filters import Filters, WrongFilter, numbers
from .found import Found
from .people_pages import FILE_HEADER, Place, file_lines, people_results
from .places import degrees, kilometres

SORTS = ("near", "newest", "oldest", "largest")
MOST_PER_PAGE = 2000
PER_PAGE = 50
FRANCE_CENTRE = (2.5, 46.6)

COMPANIES = COMPANY_COLUMNS.format(match_rank="0") + " WHERE c.siret = ANY(:ids)"

# A CSV file is read from the database this many at a time.
FILE_PART = 5000
MOST_IN_FILE = 500_000
COMPANY_COLUMNS_IN_FILE = {
    "siret": "c.siret",
    "name": "c.name",
    "company": "coalesce(c.legal_name, c.name)",
    "activity": "c.activity",
    "activity_label": "a.label",
    "legal_form": "f.label",
    "size": "c.category",
    "employees_band": "c.workforce",
    "address": "c.address",
    "postcode": "c.postcode",
    "town": "c.town",
    "commune": "c.commune",
    "opened": "c.opened",
    "closed": "c.closed",
    "head_office": "c.head_office",
    "lon": "c.lon",
    "lat": "c.lat",
    "place_approximate": "c.rough",
}
COMPANY_HEADER = tuple(COMPANY_COLUMNS_IN_FILE)
FILE_COMPANIES = f"""
    SELECT {", ".join(COMPANY_COLUMNS_IN_FILE.values())}
      FROM extra.company c
      LEFT JOIN extra.activity a ON a.code = c.activity
      LEFT JOIN extra.legal_form f ON f.code = c.legal_form
     WHERE c.siret = ANY(:ids)
"""


@dataclass(frozen=True)
class View:
    """Which part of what was found, and in what order."""

    sort: str = "near"
    centre: tuple[float, float] = FRANCE_CENTRE
    page: int = 0
    size: int = PER_PAGE
    bounds: tuple[float, float, float, float] | None = None
    place: int | None = None  # one place's results (tiles.py)
    only: int | None = None  # one result, by its id


VIEW_PARAMETERS = ("sort", "centre", "page", "size", "bounds", "place", "only")


def read_view(parameters: Mapping[str, str]) -> View:
    """The view the address asks for (its VIEW_PARAMETERS)."""
    sort = parameters.get("sort", "near")
    if sort not in SORTS:
        raise WrongFilter(f"sort: one of {', '.join(SORTS)}")
    try:
        lon, lat = numbers(parameters["centre"]) if "centre" in parameters else FRANCE_CENTRE
        west, south, east, north = numbers(parameters["bounds"]) if "bounds" in parameters else [0.0] * 4
        return View(
            sort=sort,
            centre=(lon, lat),
            page=max(0, int(parameters.get("page", 0))),
            size=max(1, min(int(parameters.get("size", PER_PAGE)), MOST_PER_PAGE)),
            bounds=(west, south, east, north) if "bounds" in parameters else None,
            place=int(parameters["place"]) if "place" in parameters else None,
            only=int(parameters["only"]) if "only" in parameters else None,
        )
    except ValueError:
        raise WrongFilter(
            "centre: lon~lat; bounds: west~south~east~north; page, size, place, only: numbers"
        ) from None


def page_of(found: Found, view: View) -> tuple[int, NDArray[np.intp]]:
    """How many are in the part asked for, and which are on the page."""
    part = part_of(found, view)
    wanted = min((view.page + 1) * view.size, len(part))
    keys = sort_keys(found, part, view)
    # Only the first pages are put in order: sorting millions takes a second.
    first = np.argpartition(keys, wanted - 1)[:wanted] if 0 < wanted < len(part) else np.arange(len(part))
    ordered = part[first[np.argsort(keys[first], kind="stable")]]
    return len(part), ordered[view.page * view.size :]


def places_of(found: Found, which: NDArray[np.intp]) -> list[Place]:
    """Where some of the results are."""
    lon, lat = degrees(found.codes[which])
    return list(zip(lon.tolist(), lat.tolist()))


def part_of(found: Found, view: View) -> NDArray[np.intp]:
    if view.only is not None:
        return np.flatnonzero(found.ids == view.only)
    if view.place is not None:
        start, end = np.searchsorted(found.codes, [view.place, view.place + 1])
        return np.arange(start, end)
    if view.bounds is None:
        return np.arange(len(found))
    west, south, east, north = view.bounds
    lon, lat = degrees(found.codes)
    return np.flatnonzero((lon >= west) & (lon <= east) & (lat >= south) & (lat <= north))


def sort_keys(found: Found, part: NDArray[np.intp], view: View) -> NDArray[np.float64]:
    """What the results are ordered by, the smallest first; those not dated last."""
    if view.sort == "near":
        return kilometres(*degrees(found.codes[part]), *view.centre)
    if view.sort == "largest":
        return -found.sizes[part].astype(np.float64)
    days = found.days[part].astype(np.float64)
    return np.where(days == 0, np.inf, days if view.sort == "oldest" else -days)


async def company_results(database: AsyncConnection, ids: list[int]) -> list[dict]:
    """The companies of these ids, in their order."""
    rows = await database.execute(text(COMPANIES), {"ids": ids})
    by_id = {row.siret: company_result(row._mapping) for row in rows}
    for result in by_id.values():
        del result["match_rank"]
    return [by_id[one] for one in ids if one in by_id]


async def results(
    database: AsyncConnection, found: Found, which: NDArray[np.intp], filters: Filters
) -> list[dict]:
    """Some of what was found, in their order."""
    ids = found.ids[which].tolist()
    if filters.people:
        return await people_results(database, ids, places_of(found, which), offices=filters.office)
    return await company_results(database, ids)


async def csv_file(database: AsyncConnection, found: Found, filters: Filters) -> AsyncIterator[str]:
    """The results as a CSV file, a part at a time; its first character tells Excel it's
    UTF-8."""
    yield "\ufeff" + csv_text([FILE_HEADER if filters.people else COMPANY_HEADER])
    for start in range(0, len(found), FILE_PART):
        which = np.arange(start, min(start + FILE_PART, len(found)))
        ids = found.ids[which].tolist()
        if filters.people:
            lines = await file_lines(database, ids, places_of(found, which), filters.office)
        else:
            lines = [tuple(row) for row in await database.execute(text(FILE_COMPANIES), {"ids": ids})]
        yield csv_text(lines)


def csv_text(lines: Iterable[Iterable]) -> str:
    written = io.StringIO()
    csv.writer(written).writerows([safe_cell(value) for value in line] for line in lines)
    return written.getvalue()


def safe_cell(value):
    """A spreadsheet runs a cell starting with these as a formula: written as text."""
    if isinstance(value, str) and value[:1] in ("=", "+", "-", "@"):
        return f"'{value}"
    return value
