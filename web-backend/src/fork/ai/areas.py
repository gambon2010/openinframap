"""Fork: where the AI programs' tools look: around a point, or in a French commune or
département, by name or number."""

from dataclasses import dataclass

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..search.matching import plain
from .refusal import Refused

# How round the circle around a point is (sides per quarter): within 0.02 % of a true one.
CIRCLE_SIDES = 32
COMMUNE = "commune "


@dataclass(frozen=True)
class Place:
    """An area as SQL (map units, EPSG:3857) with its parameters, and what it is in words."""

    said: str
    sql: str
    parameters: dict


def circle(centre: tuple[float, float], km: float) -> Place:
    """Around a point (lat, lon)."""
    lat, lon = centre
    return Place(
        f"within {km:g} km of {lat:.5f}, {lon:.5f}",
        f"""ST_Transform(ST_Buffer(ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, :metres,
                                   {CIRCLE_SIDES})::geometry, 3857)""",
        {"lat": lat, "lon": lon, "metres": km * 1000},
    )


async def area_named(database: AsyncConnection, name: str) -> Place:
    """A département or a commune ("Bas-Rhin", "67", "Molsheim", "67300"; "commune Vienne" for the
    town of a name both have)."""
    asked = plain(name).strip()
    if not asked.startswith(COMMUNE) and (found := await departement(database, asked)):
        return found
    return await commune(database, asked.removeprefix(COMMUNE), name)


async def departement(database: AsyncConnection, asked: str) -> Place | None:
    row = (
        await database.execute(
            text(
                """SELECT d.code, d.name, ST_AsEWKB(ST_Union(c.geometry)) AS shape
                     FROM extra.departement d JOIN extra.commune c ON c.code LIKE d.code || '%'
                    WHERE lower(d.code) = :asked OR lower(unaccent(d.name)) = :asked
                    GROUP BY 1, 2 LIMIT 1"""
            ),
            {"asked": asked},
        )
    ).first()
    if row is None:
        return None
    return Place(
        f"in the département {row.name} ({row.code})",
        # Made from its communes once, not for each kind looked for in it.
        "ST_GeomFromEWKB(:shape)",
        {"shape": row.shape},
    )


async def commune(database: AsyncConnection, asked: str, name: str) -> Place:
    rows = (
        await database.execute(
            text(
                """SELECT code, name FROM extra.commune
                    WHERE lower(code) = :asked OR lower(unaccent(name)) = :asked
                    ORDER BY code LIMIT 10"""
            ),
            {"asked": asked},
        )
    ).all()
    if not rows:
        raise Refused(f'No French commune or département is called "{name}". Look around a point instead.')
    if len(rows) > 1:
        named = ", ".join(f"{row.name} ({row.code})" for row in rows)
        raise Refused(f"Several communes: {named}. Ask again with the number.")
    return Place(
        f"in {rows[0].name} ({rows[0].code})",
        "(SELECT geometry FROM extra.commune WHERE code = :area_code LIMIT 1)",
        {"area_code": rows[0].code},
    )
