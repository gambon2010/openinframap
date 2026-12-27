"""Fork: a directory search's filters as SQL: fixed pieces, their values always bound
(PostgreSQL's own $1, $2...: the rows are read by asyncpg's COPY, which SQLAlchemy
hasn't)."""

from __future__ import annotations

import datetime
import re
from dataclasses import dataclass, field
from math import cos, radians
from typing import Any

from ..search.companies import query_words
from ..search.matching import plain
from .filters import ABOUT_MANAGER, Filters, Near, Period

# Paris, Lyon and Marseille: their companies are registered in their arrondissements.
ARRONDISSEMENTS = {"75056": "751", "69123": "6938", "13055": "132"}
KM_PER_DEGREE = 111.32
# The companies' workforce bands as numbers: INSEE's, 0 when not known (their order is
# their size's).
WORKFORCE = "coalesce(c.workforce::smallint + 1, 0)::smallint"
# A département's code in two bytes ("67", "2A"; overseas "97" for all).
DEPARTEMENT = "coalesce(ascii({commune}) * 256 + ascii(substr({commune}, 2)), 0)::smallint"
# A person's companies' establishments, looked up by number: comparing every company's
# took 10 seconds.
RUN_BY = """
    SELECT theirs.siret FROM extra.company_officer o
     CROSS JOIN LATERAL (SELECT siret FROM extra.company
                          WHERE siret BETWEEN o.siren::bigint * 100000 AND o.siren::bigint * 100000 + 99999
                        ) theirs
     WHERE o.person = {}"""
# A result's flags: placed at random in its town, closed for good, an elected official.
ROUGH = 1
CLOSED = 2
ELECTED = 4
EARLIEST_BIRTH = datetime.date(1850, 1, 1)
LATEST_BIRTH = datetime.date(2100, 1, 1)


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
    conditions = Conditions()
    run_by = ""
    if filters.asks(ABOUT_MANAGER):
        people = Conditions(conditions.values)
        add_person(people, filters)
        add_role(people, filters)
        # Their companies first: one pass over each table, whatever is asked.
        run_by = f"""JOIN (SELECT DISTINCT o.siren
                             FROM extra.person p JOIN extra.company_officer o ON o.person = p.id
                            WHERE {people.sql}) run ON run.siren = c.siret / 100000"""
    add_company(conditions, filters)
    sql = f"""
        SELECT c.siret AS id, c.lon, c.lat,
               coalesce(c.opened - DATE '1900-01-01', 0)::integer AS day,
               {WORKFORCE} AS size, {DEPARTEMENT.format(commune="c.commune")} AS departement,
               (coalesce(c.rough, false)::integer * {ROUGH}
                + (c.closed IS NOT NULL)::integer * {CLOSED})::smallint AS flags
          FROM extra.company c {run_by}
         WHERE {conditions.sql}
    """
    return sql, conditions.values


def add_company(found: Conditions, filters: Filters) -> None:
    if filters.name:
        found.add(
            "extra.company_name_words(c.name, c.legal_name) @@ to_tsquery('simple', {})",
            company_words(filters.name),
        )
    if filters.activity:
        asked = list(filters.activity)
        found.add(
            """c.activity = ANY(ARRAY(SELECT code FROM extra.activity
                                       WHERE code = ANY({}) OR division = ANY({}) OR section = ANY({})))""",
            *[asked] * 3,
        )
    add_areas(found, filters.area, "c.commune", "c.postcode = ANY({})")
    add_places(found, filters)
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
    if filters.run_by is not None:
        found.add(f"c.siret = ANY(ARRAY({RUN_BY}))", filters.run_by)


def add_areas(found: Conditions, areas: tuple[str, ...], commune: str, has_postcode: str) -> None:
    """In any of the areas, by this column with a commune's code (a département's starts
    its communes') and this condition on a list of postcodes."""
    if not areas:
        return
    named = [area.split(":") for area in areas]
    prefixes = [ARRONDISSEMENTS.get(code, code) + "%" for kind, code in named if kind != "postcode"]
    postcodes = [code for kind, code in named if kind == "postcode"]
    found.add(f"({commune} LIKE ANY({{}}) OR {has_postcode})", prefixes, postcodes)


def add_places(found: Conditions, filters: Filters, table: str = "c") -> None:
    """Near a point, inside what's drawn, by this table's lon and lat; in the box around
    both first, which is quicker."""
    box = box_around(filters)
    if box:
        west, south, east, north = box
        found.add(f"{table}.lon BETWEEN {{}} AND {{}}", west, east)
        found.add(f"{table}.lat BETWEEN {{}} AND {{}}", south, north)
    if filters.near:
        near = filters.near
        found.add(f"{kilometres_from(table)} <= {{}}", near.lat, near.lat, near.lon, near.km)
    if filters.inside:
        corners = ",".join(f"({lon},{lat})" for lon, lat in filters.inside)
        found.add(f"{{}}::text::polygon @> point({table}.lon, {table}.lat)", f"({corners})")


def kilometres_from(table: str) -> str:
    """How far this table's lon and lat are from a point: its latitude (twice), its
    longitude."""
    lon, lat = f"{table}.lon", f"{table}.lat"
    return f"""12742 * asin(sqrt(least(1, power(sin(radians({lat} - {{}}) / 2), 2)
        + cos(radians({{}})) * cos(radians({lat})) * power(sin(radians({lon} - {{}}) / 2), 2))))"""


def add_state(found: Conditions, filters: Filters) -> None:
    if filters.state != "all":
        found.add("c.closed IS NULL" if filters.state == "open" else "c.closed IS NOT NULL")
    add_period(found, "c.opened", filters.opened)
    add_period(found, "c.closed", filters.closed)


def add_person(found: Conditions, filters: Filters) -> None:
    """What's asked of a person running companies (p: extra.person)."""
    if filters.person:
        found.add(
            "extra.officer_words(p.last_name, p.used_name, p.first_names) @@ to_tsquery('simple', {})",
            person_words(filters.person),
        )
    if filters.born:
        start, after = filters.born.first_day, filters.born.day_after
        # Text, as their month is written ("1964-03"); 261 impossible ones ("9998-12") are
        # never between two dates.
        found.add("p.born >= {}", f"{start or EARLIEST_BIRTH:%Y-%m}")
        found.add("p.born < {}", f"{after or LATEST_BIRTH:%Y-%m}")
    add_areas(found, filters.home, "p.home_commune", "p.home_postcode = ANY({})")
    if filters.runs:
        found.add("p.companies >= {}", filters.runs)


def add_role(found: Conditions, filters: Filters) -> None:
    """What they are in the company (o: extra.company_officer)."""
    if filters.role:
        found.add("o.role = ANY({})", list(filters.role))


def company_words(name: str) -> str:
    """A company's name's words as a full-text query, the last one maybe its start only."""
    words = query_words(name)
    assert words, "filters.py: read_name"
    return words["words"]


def person_words(name: str) -> str:
    """A person's name's words as a full-text query, each whole: "martin" isn't Martine nor
    Martinez."""
    return " & ".join(re.findall(r"\w+", plain(name)))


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
