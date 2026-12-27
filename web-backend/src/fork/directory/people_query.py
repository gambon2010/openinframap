"""Fork: a directory search for people as SQL (query.py has the companies'): those running
companies, each once, at the company asked for (else their main one) or in the town they
live in; and the elected officials, at their town hall or in their département."""

from __future__ import annotations

from typing import Any

from .filters import ABOUT_COMPANY, ABOUT_ELECTED, ONLY_COMPANY, Filters
from .query import (
    ARRONDISSEMENTS,
    CLOSED,
    DEPARTEMENT,
    ELECTED,
    ROUGH,
    Conditions,
    add_areas,
    add_company,
    add_person,
    add_places,
    add_role,
    person_words,
)

# When they were born, in days since 1900, about: their month is all that's known.
BIRTH_DAY = """coalesce((left(p.born, 4)::integer - 1900) * 365 + right(p.born, 2)::integer * 30, 0)"""
# Paris, Lyon and Marseille have one town hall for all their arrondissements.
TOWN_HALL = "LEFT JOIN search_town_hall t ON t.commune = CASE {cities} ELSE p.home_commune END".format(
    cities=" ".join(
        f"WHEN p.home_commune LIKE '{prefix}%' THEN '{city}'" for city, prefix in ARRONDISSEMENTS.items()
    )
)
# An elected official's offices, as conditions on their mandate; the others are the
# register's files (`kind`).
OFFICES = {
    "mayor": "m.office = 'Maire'",
    "deputy_mayor": "(m.kind = 'cm' AND m.office ILIKE '%adjoint au maire')",
}
# Their commune has one of the postcodes asked for.
HAS_POSTCODE = "m.commune IN (SELECT commune FROM extra.postcode WHERE postcode = ANY({}))"
# A mandate's commune; else its département, which starts the code of what a deputy, a
# senator or a departmental councillor is elected to ("6702").
ELECTED_IN = "CASE WHEN m.kind IN ('dep', 'sen', 'cd') THEN left(m.area_code, 2) ELSE m.commune END"
# Their place: their town hall; the middle of their département's, roughly there; none
# for those of a region or of the French abroad.
ELECTED_PLACES = f"""
    extra.elected_mandate m
    LEFT JOIN search_town_hall t ON t.commune = m.commune
    LEFT JOIN (SELECT left(commune, 2) AS departement, avg(lon) AS lon, avg(lat) AS lat
                 FROM search_town_hall GROUP BY left(commune, 2)) d ON d.departement = {ELECTED_IN}
    CROSS JOIN LATERAL (SELECT coalesce(t.lon, d.lon) AS lon, coalesce(t.lat, d.lat) AS lat,
                               t.lon IS NULL AS rough) place
"""
ELECTED_NUMBER = "extra.elected_number(m.last_name, m.first_name, m.born)"


def people_query(filters: Filters) -> tuple[str, list[Any]]:
    """The people the filters ask for, as found.py reads them (ROW): two registers, each
    left out when asked for what it doesn't say."""
    values: list[Any] = []
    parts = []
    if not filters.asks(ABOUT_ELECTED):
        search = running if filters.asks(ABOUT_COMPANY) else managers
        parts.append(search(filters, values))
    # Today's officials: none is closed.
    if not (filters.asks(ONLY_COMPANY + ("home", "role", "runs")) or filters.state == "closed"):
        parts.append(elected(filters, values))
    return " UNION ALL ".join(f"({part})" for part in parts) or NOBODY, values


def person_row(place: str | None) -> str:
    """What's read of a person: where they are by the table named `place` (None: the
    town they live in, which INPI gives without the street: a rough place)."""
    at, commune = (place, f"{place}.commune") if place else ("t", "p.home_commune")
    rough = f"coalesce({place}.rough, false)::integer" if place else "1"
    closed = f"({place}.closed)::integer" if place else "coalesce(p.closed, false)::integer"
    return f"""p.id, coalesce({at}.lon, 'NaN')::real AS lon, coalesce({at}.lat, 'NaN')::real AS lat,
               {BIRTH_DAY}::integer AS day, p.companies::smallint AS size,
               {DEPARTEMENT.format(commune=commune)} AS departement,
               ({rough} * {ROUGH} + coalesce({closed}, 0) * {CLOSED})::smallint AS flags"""


# Asked for an office and a company: no register has both.
NOBODY = f"SELECT {person_row('p')} FROM extra.person p WHERE false"


def managers(filters: Filters, values: list[Any]) -> str:
    """The people themselves asked about: their main company is known (extra.person)."""
    people = Conditions(values)
    add_person(people, filters)
    if filters.role:
        people.add(
            "p.id IN (SELECT person FROM extra.company_officer WHERE role = ANY({}))", list(filters.role)
        )
    if filters.state != "all":
        people.add("p.closed IS NOT TRUE" if filters.state == "open" else "p.closed")
    if filters.exact_places:
        people.add("NOT p.rough")
    at_home = filters.people == "home"
    return f"""SELECT {person_row(None if at_home else "p")}
                 FROM extra.person p {TOWN_HALL if at_home else ""}
                WHERE {people.sql}"""


def running(filters: Filters, values: list[Any]) -> str:
    """The people running the companies asked for, each at the newest open one of those.
    Not kept apart (MATERIALIZED): what reads them couldn't then be shared between
    processes, four times slower."""
    companies, people = Conditions(values), Conditions(values)
    add_company(companies, filters)
    add_person(people, filters)
    add_role(people, filters)
    at_home = filters.people == "home"
    return f"""
        WITH c AS (
            SELECT c.siret / 100000 AS siren, c.lon, c.lat, c.commune, c.opened, c.rough,
                   c.closed IS NOT NULL AS closed
              FROM extra.company c WHERE {companies.sql}
        )
        SELECT DISTINCT ON (p.id) {person_row(None if at_home else "c")}
          FROM c JOIN extra.company_officer o ON o.siren = c.siren
          JOIN extra.person p ON p.id = o.person {TOWN_HALL if at_home else ""}
         WHERE {people.sql}
         ORDER BY p.id, c.closed, c.opened DESC NULLS LAST"""


def elected(filters: Filters, values: list[Any]) -> str:
    """The elected officials, each once: at a town hall if one of their mandates has it,
    else in the middle of their département."""
    mandates = Conditions(values)
    if filters.person:
        mandates.add(
            "extra.officer_words(m.last_name, NULL, m.first_name) @@ to_tsquery('simple', {})",
            person_words(filters.person),
        )
    if filters.born and filters.born.first_day:
        mandates.add("m.born >= {}", filters.born.first_day)
    if filters.born and filters.born.day_after:
        mandates.add("m.born < {}", filters.born.day_after)
    if filters.office:
        kinds = [office for office in filters.office if office not in OFFICES]
        asked = [OFFICES[office] for office in filters.office if office in OFFICES]
        mandates.add(f"({' OR '.join([*asked, 'm.kind = ANY({})'])})", kinds)
    add_areas(mandates, filters.area, ELECTED_IN, HAS_POSTCODE)
    add_places(mandates, filters, "place")
    if filters.exact_places:
        mandates.add("NOT place.rough")
    if filters.label:
        mandates.add("m.label = ANY({})", list(filters.label))
    return f"""SELECT DISTINCT ON ({ELECTED_NUMBER}) {ELECTED_NUMBER} AS id,
                      coalesce(place.lon, 'NaN')::real, coalesce(place.lat, 'NaN')::real,
                      coalesce(m.born - DATE '1900-01-01', 0)::integer, 0::smallint,
                      {DEPARTEMENT.format(commune=ELECTED_IN)},
                      ({ELECTED} + place.rough::integer * {ROUGH})::smallint
                 FROM {ELECTED_PLACES}
                WHERE {mandates.sql}
                ORDER BY {ELECTED_NUMBER}, place.lon IS NULL, place.rough"""
