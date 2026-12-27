"""Fork: a directory search's filters as SQL: fixed pieces, their values always bound
(PostgreSQL's own $1, $2...: the rows are read by asyncpg's COPY, which SQLAlchemy
hasn't)."""

from __future__ import annotations

from dataclasses import dataclass, field
from math import cos, radians
from typing import Any

from ..search.companies import query_words
from .filters import Filters, Near, Period

# Paris, Lyon and Marseille: their companies are registered in their arrondissements.
ARRONDISSEMENTS = {"75056": "751", "69123": "6938", "13055": "132"}
KM_PER_DEGREE = 111.32
# The companies' workforce bands as numbers: INSEE's, 0 when not known (their order is
# their size's).
WORKFORCE = "coalesce(c.workforce::smallint + 1, 0)::smallint"
# A département's code in two bytes ("67", "2A"; overseas "97" for all).
DEPARTEMENT = "coalesce(ascii(c.commune) * 256 + ascii(substr(c.commune, 2)), 0)::smallint"


@dataclass
class Conditions:
    """An SQL condition put together: `{}` in a piece is its next value."""

    values: list[Any] = field(default_factory=list)
    pieces: list[str] = field(default_factory=list)

    def add(self, piece: str, *values: Any) -> None:
        for value in values:
            self.values.append(value)
            piece = piece.replace("{}", f"${len(self.values)}", 1)
        self.pieces.append(piece)

    @property
    def sql(self) -> str:
        return " AND ".join(self.pieces) or "TRUE"


def companies_query(filters: Filters) -> tuple[str, list[Any]]:
    """The establishments the filters ask for, as found.py reads them (ROW)."""
    conditions = company_conditions(filters)
    sql = f"""
        SELECT c.siret AS id, c.lon, c.lat,
               coalesce(c.opened - DATE '1900-01-01', 0)::integer AS day,
               {WORKFORCE} AS size, {DEPARTEMENT} AS departement,
               (coalesce(c.rough, false)::integer + 2 * (c.closed IS NOT NULL)::integer)::smallint AS flags
          FROM extra.company c
         WHERE {conditions.sql}
    """
    return sql, conditions.values


def company_conditions(filters: Filters) -> Conditions:
    found = Conditions()
    if filters.name:
        words = query_words(filters.name)
        assert words, "filters.py: read_name"
        found.add(
            "extra.company_name_words(c.name, c.legal_name) @@ to_tsquery('simple', {})", words["words"]
        )
    if filters.activity:
        asked = list(filters.activity)
        found.add(
            """c.activity = ANY(ARRAY(SELECT code FROM extra.activity
                                       WHERE code = ANY({}) OR division = ANY({}) OR section = ANY({})))""",
            *[asked] * 3,
        )
    add_areas(found, filters.area)
    add_box(found, filters)
    add_state(found, filters)
    if filters.employees:
        smallest, largest = filters.employees
        found.add("c.workforce BETWEEN {} AND {}", smallest or "00", largest or "99")
    if filters.form:
        found.add("c.legal_form LIKE ANY({})", [f"{form}%" for form in filters.form])
    if filters.category:
        found.add("c.category = ANY({})", list(filters.category))
    if filters.head_offices:
        found.add("c.head_office")
    if filters.exact_places:
        found.add("NOT c.rough")
    return found


def add_areas(found: Conditions, areas: tuple[str, ...]) -> None:
    """In any of the areas: a département's code starts its communes'."""
    if not areas:
        return
    named = [area.split(":") for area in areas]
    prefixes = [ARRONDISSEMENTS.get(code, code) + "%" for kind, code in named if kind != "postcode"]
    postcodes = [code for kind, code in named if kind == "postcode"]
    found.add("(c.commune LIKE ANY({}) OR c.postcode = ANY({}))", prefixes, postcodes)


def add_box(found: Conditions, filters: Filters) -> None:
    """In the box around what's drawn or near (places.py keeps what's really inside)."""
    box = box_around(filters)
    if box:
        west, south, east, north = box
        found.add("c.lon BETWEEN {} AND {}", west, east)
        found.add("c.lat BETWEEN {} AND {}", south, north)


def add_state(found: Conditions, filters: Filters) -> None:
    if filters.state != "all":
        found.add("c.closed IS NULL" if filters.state == "open" else "c.closed IS NOT NULL")
    add_period(found, "c.opened", filters.opened)
    add_period(found, "c.closed", filters.closed)


def add_period(found: Conditions, column: str, period: Period | None) -> None:
    if period and period.first_day:
        found.add(column + " >= {}", period.first_day)
    if period and period.day_after:
        found.add(column + " < {}", period.day_after)


def box_around(filters: Filters) -> tuple[float, float, float, float] | None:
    """West, south, east, north of what the places must be in; None: anywhere."""
    boxes = []
    if filters.near:
        boxes.append(box_near(filters.near))
    if filters.inside:
        lons, lats = zip(*filters.inside)
        boxes.append((min(lons), min(lats), max(lons), max(lats)))
    if not boxes:
        return None
    wests, souths, easts, norths = zip(*boxes)
    return max(wests), max(souths), min(easts), min(norths)


def box_near(near: Near) -> tuple[float, float, float, float]:
    high = near.km / KM_PER_DEGREE
    wide = high / cos(radians(near.lat))
    return near.lon - wide, near.lat - high, near.lon + wide, near.lat + high
