"""Fork: the places whose satellite images are kept (userdata.satellite_place), shared by
every account: anyone adds one or its dates; whoever made it, or an admin, deletes."""

from __future__ import annotations

from collections.abc import Collection
from dataclasses import dataclass
from datetime import date
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.exceptions import HTTPException

from ..userdata.users import User
from .squares import Area, Square

LONGEST_NAME = 200


@dataclass(frozen=True)
class Place:
    id: int
    name: str
    area: Area
    days: tuple[date, ...]
    made_by: str | None

    def squares(self) -> set[tuple[Square, date]]:
        """Each square of each day."""
        return {(square, day) for day in self.days for square in self.area.squares()}


def place_of(row: Any) -> Place:
    made_by = None if row.made_by is None else str(row.made_by)
    return Place(row.id, row.name, Area.named(row.area), tuple(sorted(row.days)), made_by)


async def all_places(db: AsyncConnection) -> list[Place]:
    rows = await db.execute(text("SELECT * FROM userdata.satellite_place ORDER BY lower(name), id"))
    return [place_of(row) for row in rows]


async def place(db: AsyncConnection, place_id: int) -> Place:
    found = await db.execute(text("SELECT * FROM userdata.satellite_place WHERE id = :id"), {"id": place_id})
    row = found.first()
    if row is None:
        raise HTTPException(404, "This place was deleted")
    return place_of(row)


async def make_place(db: AsyncConnection, user: User, name: str, area: Area) -> int:
    """The place of an area: the one there is, else a new one."""
    made = await db.execute(
        text(
            """INSERT INTO userdata.satellite_place (name, area, made_by)
               VALUES (:name, :area, CAST(:user AS integer))
               ON CONFLICT (area) DO UPDATE SET area = excluded.area RETURNING id"""
        ),
        {"name": name, "area": area.name, "user": int(user.id) if user.id else None},
    )
    place_id = int(made.scalar_one())
    await db.commit()
    return place_id


async def add_days(db: AsyncConnection, place_id: int, days: Collection[date]) -> None:
    await db.execute(
        text(
            """UPDATE userdata.satellite_place
                  SET days = ARRAY(SELECT DISTINCT unnest(days || CAST(:days AS date[])) ORDER BY 1)
                WHERE id = :id"""
        ),
        {"id": place_id, "days": list(days)},
    )
    await db.commit()


async def remove_day(db: AsyncConnection, place_id: int, day: date) -> None:
    await db.execute(
        text("UPDATE userdata.satellite_place SET days = array_remove(days, :day) WHERE id = :id"),
        {"id": place_id, "day": day},
    )
    await db.commit()


async def rename(db: AsyncConnection, place_id: int, name: str) -> None:
    await db.execute(
        text("UPDATE userdata.satellite_place SET name = :name WHERE id = :id"),
        {"id": place_id, "name": name},
    )
    await db.commit()


async def delete_place(db: AsyncConnection, place_id: int) -> None:
    await db.execute(text("DELETE FROM userdata.satellite_place WHERE id = :id"), {"id": place_id})
    await db.commit()


def may_delete(user: User, place: Place) -> bool:
    return user.is_admin or (user.id is not None and user.id == place.made_by)


def only_of(place: Place, others: Collection[Place]) -> set[tuple[Square, date]]:
    """Its squares no other place has: what deleting it frees."""
    shared = set().union(*(other.squares() for other in others if other.id != place.id))
    return place.squares() - shared


def asked_name(value: Any) -> str:
    name = str(value or "").strip()
    if not name:
        raise HTTPException(400, "A place needs a name")
    return name[:LONGEST_NAME]


async def commune_at(db: AsyncConnection, area: Area) -> str | None:
    """The commune in the middle of an area, to name it after (France's, when they're in
    the database)."""
    if not await db.scalar(text("SELECT to_regclass('extra.commune') IS NOT NULL")):
        return None
    west, south, east, north = area.mercator
    found = await db.scalar(
        text(
            """SELECT name FROM extra.commune
                WHERE ST_Intersects(geometry, ST_SetSRID(ST_MakePoint(:x, :y), 3857)) LIMIT 1"""
        ),
        {"x": (west + east) / 2, "y": (south + north) / 2},
    )
    return str(found) if found else None
