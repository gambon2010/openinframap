"""Fork: what a directory search asks for (__init__.py), read from the address's
parameters: only the known ones, checked, so the same search is always the same `key`."""

import datetime
import re
from collections.abc import Callable, Mapping
from dataclasses import dataclass, fields
from typing import Any
from urllib.parse import urlencode

from ..people import LARGEST_NUMBER
from ..search.companies import query_words

# A list of codes longer than this is a mistake.
MOST_CODES = 200
# An area drawn on the map: more corners than this don't fit in an address.
MOST_CORNERS = 200
FARTHEST_KM = 500.0

ACTIVITY = re.compile(r"^([A-U]|\d{2}|\d{2}\.\d{2}[A-Z])$")
LEGAL_FORM = re.compile(r"^\d{1,4}$")
WORKFORCE_BAND = re.compile(r"^\d{2}$")
# "departement:67", "commune:67300", "postcode:67120".
AREA = re.compile(r"^(departement:(\d{2,3}|2[AB])|commune:(\d{5}|2[AB]\d{3})|postcode:\d{5})$")
# "1959" or "1959-03".
PERIOD = re.compile(r"^(1[89]|20)\d{2}(-(0[1-9]|1[0-2]))?$")

# These alone find every company in France: not a search yet (modules/directory/filters.ts
# has the same; its test checks).
NOT_NARROWING = ("people", "state", "head_offices", "exact_places")
# Those that ask something of the company: the people listed are then the ones running it.
ONLY_COMPANY = ("name", "activity", "opened", "closed", "employees", "form", "category", "run_by")
PLACES = ("area", "near", "inside")
ABOUT_COMPANY = ONLY_COMPANY + PLACES
# Those about the people running companies, and those only elected officials have.
ABOUT_MANAGER = ("person", "born", "home", "role", "runs")
ABOUT_ELECTED = ("office", "label")

STATES = ("open", "closed", "all")
# Where people are drawn: at their company, or in the town they live in.
PEOPLE_AT = ("work", "home")
CATEGORIES = ("PME", "ETI", "GE")
# INPI's codes for what someone is in a company (extra.officer_role).
ROLE = re.compile(r"^(\d{1,3}|EI)$")
# An elected official's office: a mayor, a deputy mayor, else the register's file.
OFFICE = re.compile(r"^(mayor|deputy_mayor|cm|epci|ca|cd|cr|ma|dep|sen|rpe|consfde|afe)$")
POLITICAL_LABEL = re.compile(r"^L[A-Z]{2,4}$")
MOST_COMPANIES_RUN = 10_000


class WrongFilter(ValueError):
    """A parameter that isn't one, or a value it can't have."""


@dataclass(frozen=True)
class Period:
    """From one year or month to another, both included, either left open."""

    start: str = ""
    end: str = ""

    @property
    def first_day(self) -> datetime.date | None:
        if not self.start:
            return None
        year, month = (*map(int, self.start.split("-")), 1)[:2]
        return datetime.date(year, month, 1)

    @property
    def day_after(self) -> datetime.date | None:
        if not self.end:
            return None
        year, *month = map(int, self.end.split("-"))
        if not month or month[0] == 12:
            return datetime.date(year + 1, 1, 1)
        return datetime.date(year, month[0] + 1, 1)


@dataclass(frozen=True)
class Near:
    lon: float
    lat: float
    km: float


@dataclass(frozen=True)
class Filters:
    """A search's filters, by their parameter's name; an empty one isn't used."""

    # What's listed: companies, or people (PEOPLE_AT says where they are).
    people: str = ""
    name: str = ""
    activity: tuple[str, ...] = ()
    area: tuple[str, ...] = ()
    near: Near | None = None
    inside: tuple[tuple[float, float], ...] = ()
    state: str = "open"
    opened: Period | None = None
    closed: Period | None = None
    employees: tuple[str, str] | None = None
    form: tuple[str, ...] = ()
    category: tuple[str, ...] = ()
    head_offices: bool = False
    exact_places: bool = False
    run_by: int | None = None  # a person's number
    person: str = ""
    born: Period | None = None
    home: tuple[str, ...] = ()
    role: tuple[str, ...] = ()
    runs: int = 0  # at least this many companies
    office: tuple[str, ...] = ()
    label: tuple[str, ...] = ()

    def asks(self, names: tuple[str, ...]) -> bool:
        """Whether any of these filters is set."""
        return any(
            getattr(self, field.name) != field.default for field in fields(self) if field.name in names
        )

    @property
    def narrowed(self) -> bool:
        """Whether it asks for something: without, it's every company in France."""
        ignored = NOT_NARROWING if self.people else NOT_NARROWING + ABOUT_ELECTED
        return self.asks(tuple(field.name for field in fields(self) if field.name not in ignored))


def read_name(value: str) -> str:
    if query_words(value) is None:
        raise WrongFilter("name: at least 3 letters")
    return " ".join(value.lower().split())


def codes(pattern: re.Pattern[str]) -> Callable[[str], tuple[str, ...]]:
    """Reads codes separated by commas, in order, so the same ones are the same search."""

    def read(value: str) -> tuple[str, ...]:
        found = tuple(sorted(set(value.split(","))))
        if len(found) > MOST_CODES or not all(pattern.match(code) for code in found):
            raise WrongFilter(f"not codes it can have: {value[:100]}")
        return found

    return read


def one_of(*choices: str) -> Callable[[str], str]:
    def read(value: str) -> str:
        if value not in choices:
            raise WrongFilter(f"not one of {', '.join(choices)}: {value[:100]}")
        return value

    return read


def span(value: str, pattern: re.Pattern[str]) -> tuple[str, str]:
    """ "1950..1959": two values, one of them may be missing."""
    start, dots, end = value.partition("..")
    if not dots or not (start or end) or not all(pattern.match(side) for side in (start, end) if side):
        raise WrongFilter(f"not from..to: {value[:100]}")
    return start, end


def read_period(value: str) -> Period:
    return Period(*span(value, PERIOD))


def read_employees(value: str) -> tuple[str, str]:
    return span(value, WORKFORCE_BAND)


def numbers(value: str) -> list[float]:
    """Numbers separated by ~ (it stays as it is in an address)."""
    try:
        found = [float(number) for number in value.split("~")]
    except ValueError:
        raise WrongFilter(f"not numbers: {value[:100]}") from None
    return found


def check_place(lon: float, lat: float) -> None:
    if not (-180 <= lon <= 180 and -85 <= lat <= 85):
        raise WrongFilter(f"not a place: {lon}, {lat}")


def read_near(value: str) -> Near:
    found = numbers(value)
    if len(found) != 3 or not 0 < found[2] <= FARTHEST_KM:
        raise WrongFilter("near: lon~lat~km")
    check_place(found[0], found[1])
    return Near(*found)


def read_inside(value: str) -> tuple[tuple[float, float], ...]:
    found = numbers(value)
    corners = tuple(zip(found[::2], found[1::2]))
    if len(found) % 2 or not 3 <= len(corners) <= MOST_CORNERS:
        raise WrongFilter(f"inside: 3 to {MOST_CORNERS} corners, lon~lat each")
    for lon, lat in corners:
        check_place(lon, lat)
    return corners


def read_number(most: int) -> Callable[[str], int]:
    def read(value: str) -> int:
        if not re.fullmatch(r"-?\d{1,19}", value) or abs(int(value)) > most:
            raise WrongFilter(f"not a number it can be: {value[:100]}")
        return int(value)

    return read


def read_yes(value: str) -> bool:
    if value != "1":
        raise WrongFilter("1, or nothing")
    return True


READERS: dict[str, Callable[[str], Any]] = {
    "people": one_of(*PEOPLE_AT),
    "name": read_name,
    "activity": codes(ACTIVITY),
    "area": codes(AREA),
    "near": read_near,
    "inside": read_inside,
    "state": one_of(*STATES),
    "opened": read_period,
    "closed": read_period,
    "employees": read_employees,
    "form": codes(LEGAL_FORM),
    "category": codes(re.compile(f"^({'|'.join(CATEGORIES)})$")),
    "head_offices": read_yes,
    "exact_places": read_yes,
    "run_by": read_number(LARGEST_NUMBER),
    "person": read_name,
    "born": read_period,
    "home": codes(AREA),
    "role": codes(ROLE),
    "runs": read_number(MOST_COMPANIES_RUN),
    "office": codes(OFFICE),
    "label": codes(POLITICAL_LABEL),
}


def read_filters(parameters: Mapping[str, str]) -> Filters:
    """The filters the parameters set; WrongFilter for one it doesn't know."""
    unknown = parameters.keys() - READERS.keys()
    if unknown:
        raise WrongFilter(f"not a filter: {', '.join(sorted(unknown))}")
    return Filters(**{name: READERS[name](value) for name, value in parameters.items() if value})


def search_key(filters: Filters) -> str:
    """The same for the same search, however its parameters were ordered."""
    return urlencode({field.name: repr(getattr(filters, field.name)) for field in fields(filters)})
