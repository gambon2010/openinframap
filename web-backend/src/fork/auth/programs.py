"""
Fork: the programs an AI model reaches the map by (docs/plans/archive/ai-access.md): each has an
account of its own, that nobody logs in with, and a key that opens /mcp (../ai/) and
nothing else. Whoever adds one says what it may do; the layers it sees are those shared
with it, as for anyone (../userdata/access.py).

    GET    /auth/programs            {programs: [...]}: those the user added
    POST   /auth/programs            {name}: adds one, or gives access again; its key
    PATCH  /auth/programs/{id}       {may_read?, may_change?, may_delete?}
    POST   /auth/programs/{id}/key   a new key, the old one ends
    DELETE /auth/programs/{id}       takes its access away
"""

from __future__ import annotations

import secrets
from dataclasses import dataclass
from typing import Any

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from ... import Request, get_db
from ..userdata.layers import read_json
from ..userdata.schema import ensure_schema
from ..userdata.users import User, current_user
from .sessions import token_hash

# Where a program's key is asked for, and the only place it opens.
PROGRAMS_PATH = "/mcp"
RIGHTS = ("may_read", "may_change", "may_delete")
# Not a password's hash (passwords.py): no password opens the account.
NO_PASSWORD = "program"
# Its last use is noted once a minute at most.
NOTE_USE_EVERY = "1 minute"


@dataclass(frozen=True)
class Program:
    user: User
    # Whose it is: the layers it makes are theirs.
    made_by: int
    may_read: bool
    may_change: bool
    may_delete: bool


async def program_of(database: AsyncConnection, key: str | None) -> Program | None:
    """The program a key belongs to; none once its access, or the account of whoever added
    it, is taken away."""
    if not key:
        return None
    row = (
        await database.execute(
            text(
                """SELECT u.id, u.name, p.made_by, p.may_read, p.may_change, p.may_delete
                     FROM userdata.ai_program AS p
                     JOIN userdata.app_user AS u ON u.id = p.user_id
                     JOIN userdata.app_user AS maker ON maker.id = p.made_by
                    WHERE p.key_hash = :hash AND NOT u.disabled AND NOT maker.disabled"""
            ),
            {"hash": token_hash(key)},
        )
    ).first()
    if row is None:
        return None
    await note_use(database, row.id)
    user = User(id=str(row.id), name=row.name)
    return Program(user, row.made_by, row.may_read, row.may_change, row.may_delete)


async def note_use(database: AsyncConnection, user_id: int) -> None:
    await database.execute(
        text(
            f"""UPDATE userdata.ai_program SET last_used_at = now()
                 WHERE user_id = :id
                   AND (last_used_at IS NULL OR last_used_at < now() - interval '{NOTE_USE_EVERY}')"""
        ),
        {"id": user_id},
    )
    await database.commit()


def new_key() -> str:
    return f"oim_{secrets.token_urlsafe(32)}"


def my_id(request: Request) -> int:
    user = current_user(request)
    if user.id is None:
        raise HTTPException(401, "Log in first")
    return int(user.id)


async def programs(request: Request) -> Response:
    db = get_db(request)
    await ensure_schema(db)
    me = my_id(request)
    if request.method == "POST":
        return JSONResponse(await add(db, me, await read_json(request)))
    rows = await db.execute(
        text(
            """SELECT u.id, u.name, p.may_read, p.may_change, p.may_delete, p.last_used_at
                 FROM userdata.ai_program AS p JOIN userdata.app_user AS u ON u.id = p.user_id
                WHERE p.made_by = :me AND p.key_hash IS NOT NULL ORDER BY lower(u.name)"""
        ),
        {"me": me},
    )
    return JSONResponse({"programs": [program_json(row) for row in rows]})


def program_json(row: Any) -> dict:
    used = row.last_used_at
    rights = {right: getattr(row, right) for right in RIGHTS}
    return {"id": row.id, "name": row.name, **rights, "last_used_at": used and used.isoformat()}


async def add(db: AsyncConnection, me: int, body: dict) -> dict:
    """A program's account and key; the account it had before, if its access was taken away."""
    name = str(body.get("name") or "").strip()
    if not name:
        raise HTTPException(400, "A name is needed")
    key = new_key()
    user_id = await account_left(db, me, name) or await new_account(db, name)
    await db.execute(
        text(
            """INSERT INTO userdata.ai_program (user_id, made_by, key_hash) VALUES (:id, :me, :hash)
               ON CONFLICT (user_id) DO UPDATE SET key_hash = EXCLUDED.key_hash, may_read = true,
                   may_change = false, may_delete = false"""
        ),
        {"id": user_id, "me": me, "hash": token_hash(key)},
    )
    await db.commit()
    return {"id": user_id, "key": key}


async def account_left(db: AsyncConnection, me: int, name: str) -> int | None:
    """The account of a program of that name whose access they took away, open again."""
    row = await db.execute(
        text(
            """UPDATE userdata.app_user AS u SET disabled = false FROM userdata.ai_program AS p
                WHERE p.user_id = u.id AND p.made_by = :me AND p.key_hash IS NULL
                  AND lower(u.name) = lower(:name)
               RETURNING u.id"""
        ),
        {"me": me, "name": name},
    )
    return row.scalar()


async def new_account(db: AsyncConnection, name: str) -> int:
    try:
        row = await db.execute(
            text("INSERT INTO userdata.app_user (name, password_hash) VALUES (:name, :none) RETURNING id"),
            {"name": name, "none": NO_PASSWORD},
        )
    except IntegrityError:
        raise HTTPException(400, f"There's an account called {name} already")
    return row.scalar_one()


async def change_program(request: Request) -> Response:
    """Its rights changed, or its access taken away."""
    db = get_db(request)
    program = await mine(request, db)
    if request.method == "DELETE":
        await db.execute(
            text("UPDATE userdata.ai_program SET key_hash = NULL WHERE user_id = :id"), {"id": program}
        )
        await db.execute(text("UPDATE userdata.app_user SET disabled = true WHERE id = :id"), {"id": program})
    else:
        body = await read_json(request)
        changes = {right: bool(body[right]) for right in RIGHTS if right in body}
        if not changes:
            raise HTTPException(400, "Nothing to change")
        sets = ", ".join(f"{right} = :{right}" for right in changes)
        await db.execute(
            text(f"UPDATE userdata.ai_program SET {sets} WHERE user_id = :id"), {**changes, "id": program}
        )
    await db.commit()
    return JSONResponse({"ok": True})


async def renew_key(request: Request) -> Response:
    db = get_db(request)
    program = await mine(request, db)
    key = new_key()
    await db.execute(
        text("UPDATE userdata.ai_program SET key_hash = :hash WHERE user_id = :id"),
        {"hash": token_hash(key), "id": program},
    )
    await db.commit()
    return JSONResponse({"id": program, "key": key})


async def mine(request: Request, db: AsyncConnection) -> int:
    """The program asked about, 404 unless the user added it and it still has access."""
    await ensure_schema(db)
    try:
        asked = int(request.path_params["program_id"])
    except ValueError:
        raise HTTPException(400, "Invalid program")
    found = await db.execute(
        text(
            """SELECT user_id FROM userdata.ai_program
                WHERE user_id = :id AND made_by = :me AND key_hash IS NOT NULL"""
        ),
        {"id": asked, "me": my_id(request)},
    )
    if found.first() is None:
        raise HTTPException(404, "No such program")
    return asked


program_routes = [
    Route("/auth/programs", endpoint=programs, methods=["GET", "POST"]),
    Route("/auth/programs/{program_id}", endpoint=change_program, methods=["PATCH", "DELETE"]),
    Route("/auth/programs/{program_id}/key", endpoint=renew_key, methods=["POST"]),
]
