"""Fork: extra data (scripts/extra_data.py): places of an official French list (the health
register, the fuel stations) into extra.official_place, one row an entry, each tied after
to a place of the map (schema/fork/site-records.sql)."""

from __future__ import annotations

import json
from collections.abc import Iterable
from dataclasses import dataclass, field

import psycopg2.extras

WGS84, LAMBERT_93 = 4326, 2154

INSERT = """
    INSERT INTO extra.official_place (source, number, kind, name, siren, siret, phone, address,
                                      postcode, town, opened, exact, details, geometry)
    SELECT v.source, v.number, v.kind, v.name, v.siren::bigint, v.siret::bigint, v.phone, v.address,
           v.postcode, v.town, v.opened::date, v.exact, v.details::jsonb, place.g
      FROM (VALUES %s) v (source, number, kind, name, siren, siret, phone, address, postcode, town,
                          opened, exact, details, x, y, srid)
           CROSS JOIN LATERAL (SELECT ST_Transform(ST_SetSRID(ST_MakePoint(x, y), srid), 3857) AS g) place
     WHERE EXISTS (SELECT 1 FROM extra_region r WHERE ST_Intersects(r.geom, place.g))
"""


@dataclass
class OfficialPlace:
    """An entry of a list; x and y in `srid` (longitude and latitude, or Lambert 93)."""

    number: str
    kind: str  # the map's (site-kinds.sql)
    x: float
    y: float
    srid: int = WGS84
    name: str | None = None
    siren: str | None = None
    siret: str | None = None
    phone: str | None = None
    address: str | None = None
    postcode: str | None = None
    town: str | None = None
    opened: str | None = None
    # Its position is its address's, to the number; else its street's or town's.
    exact: bool = False
    details: dict = field(default_factory=dict)


def replace_places(cur, source_id: str, places: Iterable[OfficialPlace]) -> int:
    """A source's entries, replaced by these; how many are in the region."""
    cur.execute("DELETE FROM extra.official_place WHERE source = %s", (source_id,))
    rows = [row_of(source_id, place) for place in places]
    psycopg2.extras.execute_values(cur, INSERT, rows, page_size=max(len(rows), 1))
    return cur.rowcount


def row_of(source_id: str, place: OfficialPlace) -> tuple:
    return (
        source_id,
        place.number,
        place.kind,
        place.name,
        place.siren,
        place.siret,
        place.phone,
        place.address,
        place.postcode,
        place.town,
        place.opened,
        place.exact,
        json.dumps(place.details, ensure_ascii=False),
        place.x,
        place.y,
        place.srid,
    )
