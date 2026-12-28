"""Fork: situations, named points in My layers' history (userdata.situation). None is
ever deleted: one removed is put aside, and can be brought back."""

from datetime import datetime
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse, Response

from ... import Request, get_db
from .layers import read_json
from . import access
from .schema import ensure_schema
from .users import User, current_user

LONGEST_NAME = 200

# `at`: when its last change was saved, as the history's bar has it.
SITUATIONS = """SELECT s.id, s.name, s.change_id, s.author, s.author_id, s.created_at, s.layer_ids,
           s.moment, s.removed_at, s.removed_by, v.saved_at AS at
      FROM userdata.situation AS s
      LEFT JOIN userdata.change AS c ON c.id = s.change_id
      LEFT JOIN userdata.save AS v ON v.id = c.save_id"""


def iso(time: datetime | None) -> str | None:
    return time.isoformat() if time else None


def situation_json(r: Any, may_change: bool) -> dict:
    return {
        "id": r.id,
        "name": r.name,
        "change_id": r.change_id,
        "author": r.author,
        "created_at": iso(r.created_at),
        "at": iso(r.at),
        "layers": [str(layer) for layer in r.layer_ids] if r.layer_ids is not None else None,
        "moment": iso(r.moment),
        "removed_at": iso(r.removed_at),
        "removed_by": r.removed_by,
        "may_change": may_change,
    }


def visible(layer_ids: list | None, levels: dict[str, access.Level]) -> bool:
    """A situation is seen by who can view all its layers (null, from before: everyone)."""
    return layer_ids is None or all(
        access.at_least(levels.get(str(layer), "none"), "view") for layer in layer_ids
    )


def may_change(user: User, author_id: int | None, layer_ids: list | None, levels: dict) -> bool:
    """Who may rename it, remove it or bring it back: its author, or an owner of one of
    its layers (null, from before they were kept: an admin)."""
    if user.id is None or str(author_id) == user.id:
        return True
    if layer_ids is None:
        return user.is_admin
    return any(levels.get(str(layer)) == "owner" for layer in layer_ids)


def asked_name(value: Any) -> str:
    name = str(value or "").strip()
    if not name:
        raise HTTPException(400, "A situation needs a name")
    return name[:LONGEST_NAME]


def asked_moment(value: Any) -> datetime | None:
    if value is None:
        return None
    try:
        moment = datetime.fromisoformat(str(value))
    except ValueError:
        raise HTTPException(400, "Invalid moment")
    if moment.tzinfo is None:
        raise HTTPException(400, "A moment needs its time zone")
    return moment


async def asked_change(db: AsyncConnection, value: Any) -> int:
    """The change it's made after: the one asked for, else the last saved."""
    if value is not None and not isinstance(value, int):
        raise HTTPException(400, "Invalid change")
    found = (
        await db.execute(
            text("SELECT max(id) FROM userdata.change WHERE CAST(:id AS bigint) IS NULL OR id = :id"),
            {"id": value},
        )
    ).scalar()
    if found is None:
        raise HTTPException(400, "No such change" if value else "Nothing is saved yet")
    return int(found)


async def situations(request: Request) -> Response:
    """GET: the situations the user can see, oldest first, those put aside too. POST {name,
    layers, change_id?, moment?}: the layers as they were after that change (default: as
    they are now), at that moment of their items' own dates."""
    db = get_db(request)
    await ensure_schema(db)
    user = current_user(request)
    levels = await access.levels(db, user, deleted=True)
    if request.method == "POST":
        situation_id = await make_situation(db, user, levels, await read_json(request))
        return JSONResponse(await one_situation(db, user, levels, situation_id))
    rows = (await db.execute(text(f"{SITUATIONS} ORDER BY s.id"))).all()
    return JSONResponse(
        {
            "situations": [
                situation_json(r, may_change(user, r.author_id, r.layer_ids, levels))
                for r in rows
                if visible(r.layer_ids, levels)
            ]
        }
    )


async def make_situation(db: AsyncConnection, user: User, levels: dict, body: dict) -> int:
    name, moment = asked_name(body.get("name")), asked_moment(body.get("moment"))
    layers = body.get("layers")
    if not isinstance(layers, list) or not layers or not visible(layers, levels):
        raise HTTPException(400, "A situation covers layers you can see")
    change_id = await asked_change(db, body.get("change_id"))
    row = await db.execute(
        text(
            """INSERT INTO userdata.situation (name, change_id, author, author_id, layer_ids, moment)
               VALUES (:name, :change_id, :author, :author_id, CAST(:layers AS uuid[]), :moment)
               RETURNING id"""
        ),
        {
            "name": name,
            "change_id": change_id,
            "author": user.name or None,
            "author_id": int(user.id) if user.id is not None else None,
            "layers": [str(layer) for layer in layers],
            "moment": moment,
        },
    )
    situation_id = row.scalar_one()
    await db.commit()
    return situation_id


async def one_situation(db: AsyncConnection, user: User, levels: dict, situation_id: int) -> dict:
    row = (await db.execute(text(f"{SITUATIONS} WHERE s.id = :id"), {"id": situation_id})).first()
    if row is None or not visible(row.layer_ids, levels):
        raise HTTPException(404, "No such situation")
    return situation_json(row, may_change(user, row.author_id, row.layer_ids, levels))


async def change_situation(request: Request) -> Response:
    """PATCH {name?, removed?}: rename a situation, put it aside (removed: true) or bring
    it back (false)."""
    db = get_db(request)
    await ensure_schema(db)
    try:
        situation_id = int(request.path_params["situation_id"])
    except ValueError:
        raise HTTPException(400, "Invalid situation id")
    user = current_user(request)
    levels = await access.levels(db, user, deleted=True)
    now = await one_situation(db, user, levels, situation_id)
    if not now["may_change"]:
        raise HTTPException(403, "Only its author, or an owner of its layers, can change a situation")
    body = await read_json(request)
    if "name" in body:
        await db.execute(
            text("UPDATE userdata.situation SET name = :name WHERE id = :id"),
            {"id": situation_id, "name": asked_name(body["name"])},
        )
    if "removed" in body:
        await db.execute(
            text(
                """UPDATE userdata.situation
                      SET removed_at = CASE WHEN :removed THEN now() END,
                          removed_by = CASE WHEN :removed THEN CAST(:by AS text) END
                    WHERE id = :id"""
            ),
            {"id": situation_id, "removed": bool(body["removed"]), "by": user.name or None},
        )
    await db.commit()
    return JSONResponse(await one_situation(db, user, levels, situation_id))
