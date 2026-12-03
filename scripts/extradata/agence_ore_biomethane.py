"""Fork: Agence ORE's biomethane injection points (agence_ore.py downloads them): the
open sites inside the region into extra.facility, with what they're made from and
how much they inject."""

import csv
import gzip
import json
from pathlib import Path


def read_sites(path: Path) -> list[dict[str, str]]:
    """The download's rows (a small national file: read whole)."""
    with gzip.open(path, "rt", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f, delimiter=";"))


def insert_sites(cur, source: str, rows: list[dict[str, str]]) -> tuple[int, int]:
    """The open sites with a place, inserted if inside the region: (how many kept,
    how many closed)."""
    kept = closed = 0
    for row in rows:
        if row.get("site_ouvert", "").lower() not in ("1", "true", "oui"):
            closed += 1  # closed sites aren't infrastructure any more
            continue
        place = position(row)
        if place is None:
            continue
        cur.execute(
            """INSERT INTO extra.facility (source, kind, name, operator, capacity, capacity_unit,
                                          opened, details, geometry)
               SELECT %s, 'biomethane_injection', %s, NULL, NULLIF(%s, '')::numeric, 'GWh/year',
                      NULLIF(%s, '')::date, %s, g
                 FROM (SELECT ST_Transform(ST_SetSRID(ST_MakePoint(%s, %s), 4326), 3857) AS g) p
                WHERE EXISTS (SELECT 1 FROM extra_region r WHERE ST_Intersects(r.geom, p.g))""",
            (
                source,
                row.get("nom_du_projet") or None,
                row.get("capacite_de_production_gwh_an", ""),
                (row.get("date_de_mes") or "")[:10],
                json.dumps(details(row)),
                *place,
            ),
        )
        kept += cur.rowcount
    return kept, closed


def position(row: dict[str, str]) -> tuple[float, float] | None:
    """A site's longitude and latitude ("lat,lon" in the file), None if it has none."""
    try:
        lat, lon = (float(v) for v in row["coordonnees"].split(","))
    except (KeyError, ValueError):
        # No place, or not one: the site is left out.
        return None
    return lon, lat


def details(row: dict[str, str]) -> dict[str, str]:
    """What the site's card shows besides its name: those it has."""
    every = {
        "feedstock": row.get("site"),
        "process": row.get("procede"),
        "network": row.get("type_de_reseau"),
        "network_operator": row.get("grx_demandeur"),
        "planned_increase": row.get("augmentation_prevue"),
    }
    return {name: value for name, value in every.items() if value}
