"""Fork: what the official lists (health places, shelters, fuel stations) say of a place the
map draws, for its card: with place_facts.py. A place may have several entries: a hospital
and its units (schema/fork/official-ties.sql, official-sites.sql)."""

from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

OPENSTREETMAP = "OpenStreetMap"
FINESS = "FINESS"
LISTS = {"fr-finess": FINESS, "fr-fuel": "prix-carburants.gouv.fr"}
# How place_facts.py is asked for a site without an OpenStreetMap number: by its own.
OWN_KIND = "own"
# A French phone number's digits without its 0 or +33.
PHONE_DIGITS = 9

SITE = """
    SELECT id, osm_id, tags->'phone' AS phone, tags->'contact:phone' AS contact_phone,
           tags->'opening_hours' AS opening_hours,
           (SELECT left(c.code, 2) FROM extra.commune c
             WHERE c.geometry && s.geometry AND ST_Intersects(c.geometry, ST_PointOnSurface(s.geometry))
             LIMIT 1) AS department
      FROM site_feature s
     WHERE {condition}
     LIMIT 1
"""
OWN_SITE = SITE.format(condition="tags ? 'own_id' AND tags->'own_id' = CAST(CAST(:id AS bigint) AS text)")
MAPPED_SITE = SITE.format(condition="osm_id = :id AND kind = :kind")
ENTRIES = """
    SELECT p.source, p.number, p.kind, p.name, p.phone, p.address, p.postcode, p.town, p.opened, p.details
      FROM official_sign g JOIN extra.official_place p USING (source, number)
     WHERE g.site_id = :site
     ORDER BY p.kind = 'hospital' DESC, p.number
"""
# An official number of the object's that its list no longer has. Only where the whole trade
# is in the list: another health number may be of a kind that isn't imported.
UNLISTED = """
    SELECT 1
      FROM official_object o
     WHERE o.numbers <> '{}' AND oim_imposm_id(o.osm_id) = :osm_id
       AND o.kinds && ARRAY['pharmacy', 'fuel', 'laboratory']
       AND NOT EXISTS (SELECT 1 FROM extra.official_place p WHERE p.number = ANY (o.numbers))
       AND NOT EXISTS (SELECT 1 FROM official_sign g WHERE g.osm_id = o.osm_id)
       AND EXISTS (SELECT 1 FROM extra.official_place)
     LIMIT 1
"""


async def official_facts(database: AsyncConnection, kind: str, place: int) -> dict:
    """{entries, unlisted, phones, opening_hours, department} of a site; none of them for anything else."""
    if kind == OWN_KIND:
        found = await database.execute(text(OWN_SITE), {"id": place})
    else:
        found = await database.execute(text(MAPPED_SITE), {"id": place, "kind": kind})
    site = found.mappings().first()
    if site is None:
        return {"entries": [], "unlisted": False, "phones": [], "opening_hours": [], "department": None}
    rows = (await database.execute(text(ENTRIES), {"site": site["id"]})).mappings().all()
    unlisted = await database.execute(text(UNLISTED), {"osm_id": site["osm_id"]})
    return {
        "entries": [entry(row) for row in rows],
        "unlisted": unlisted.first() is not None,
        "phones": merged(
            [(site["phone"] or site["contact_phone"], OPENSTREETMAP)]
            + [(row["phone"], LISTS[row["source"]]) for row in rows],
            same_phone,
        ),
        "opening_hours": merged(
            [(site["opening_hours"], OPENSTREETMAP)]
            + [(row["details"].get("opening_hours"), LISTS[row["source"]]) for row in rows],
            str.strip,
        ),
        "department": site["department"],
    }


def entry(row) -> dict:
    """An entry as its card shows it."""
    details = {key: value for key, value in row["details"].items() if key != "opening_hours"}
    town = " ".join(part for part in (row["postcode"], row["town"]) if part)
    return {
        "list": LISTS[row["source"]],
        "number": row["number"],
        "kind": row["kind"],
        "name": row["name"],
        "address": ", ".join(part for part in (row["address"], town) if part) or None,
        "opened": row["opened"].isoformat() if row["opened"] else None,
        **details,
    }


def merged(given: list[tuple[str | None, str]], same) -> list[dict]:
    """What the sources say, each value once with those that say it: `same` gives what two
    writings of one value share."""
    found: dict[str, dict] = {}
    for value, source in given:
        if not value:
            continue
        known = found.setdefault(same(value), {"value": value, "sources": []})
        if source not in known["sources"]:
            known["sources"].append(source)
    return list(found.values())


def same_phone(phone: str) -> str:
    """The first of several numbers, however it's written."""
    digits = "".join(filter(str.isdigit, phone.split(";")[0]))
    return digits[-PHONE_DIGITS:]
