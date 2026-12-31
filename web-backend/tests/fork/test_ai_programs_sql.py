"""The AI programs' keys and rights (auth/programs.py, middleware.py) on a real PostgreSQL: a
throwaway database ("oimtest_programs"). Skipped when no database server is reachable (CI)."""

import asyncio
import json
from contextlib import asynccontextmanager
from types import SimpleNamespace

import asyncpg  # type: ignore[import-untyped]
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
from starlette.exceptions import HTTPException

from src.fork.auth import programs
from src.fork.auth.middleware import who_asks
from src.fork.auth.routes import update_user
from src.fork.userdata.schema import ensure_schema
from src.fork.userdata.users import User

NAME = "oimtest_programs"
SERVER = "postgresql://postgres:postgres@127.0.0.1:5432"
ANN, BOB = User("1", "Ann"), User("2", "Bob")


async def admin(sql: str) -> None:
    connection = await asyncpg.connect(f"{SERVER}/postgres", timeout=3)
    try:
        await connection.execute(sql)
    finally:
        await connection.close()


@asynccontextmanager
async def database():
    """An empty database with two people in it."""
    try:
        await admin(f"DROP DATABASE IF EXISTS {NAME}")
    except (OSError, asyncpg.PostgresError, TimeoutError):
        pytest.skip("no database server")
    await admin(f"CREATE DATABASE {NAME}")
    engine = create_async_engine(f"{SERVER}/{NAME}".replace("postgresql:", "postgresql+asyncpg:"))
    try:
        async with engine.connect() as db:
            await db.execute(text("CREATE EXTENSION postgis"))
            await ensure_schema(db)
            await db.execute(
                text("INSERT INTO userdata.app_user (name, password_hash) VALUES ('Ann', 'x'), ('Bob', 'x')")
            )
            await db.commit()
            yield db
    finally:
        await engine.dispose()
        await admin(f"DROP DATABASE {NAME}")


async def ask(db, endpoint, user: User, method: str = "GET", sent: dict | None = None, **path: str) -> dict:
    async def body() -> dict:
        return sent or {}

    request = SimpleNamespace(
        scope={"user": user, "db_connection": db}, method=method, json=body, path_params=path
    )
    try:
        response = await endpoint(request)
    except HTTPException:
        # As main.py's middleware ends a request.
        await db.rollback()
        raise
    return json.loads(bytes(response.body))


async def refused(status: int, asking) -> None:
    with pytest.raises(HTTPException) as error:
        await asking
    assert error.value.status_code == status


def with_key(key: str, path: str = "/mcp") -> dict:
    return {"path": path, "headers": [(b"authorization", f"Bearer {key}".encode())]}


def test_a_programs_key_opens_the_map_and_nothing_else():
    async def run():
        async with database() as db:
            key = (await ask(db, programs.programs, ANN, "POST", {"name": "Open WebUI"}))["key"]
            user, program = await who_asks(db, with_key(key))
            assert user.name == "Open WebUI" and program.made_by == 1
            # Only reading to begin with.
            assert (program.may_read, program.may_change, program.may_delete) == (True, False, False)
            assert await who_asks(db, with_key(key, "/userdata")) == (None, None)
            assert await who_asks(db, with_key("oim_wrong")) == (None, None)
            assert await who_asks(db, {"path": "/mcp", "headers": []}) == (None, None)
            hashes = await db.execute(text("SELECT key_hash FROM userdata.ai_program"))
            assert key not in hashes.scalar_one()

    asyncio.run(run())


def test_each_program_is_its_makers():
    async def run():
        async with database() as db:
            made = await ask(db, programs.programs, ANN, "POST", {"name": "Claude"})
            id_ = str(made["id"])
            assert (await ask(db, programs.programs, BOB))["programs"] == []
            for method, sent in (("PATCH", {"may_delete": True}), ("DELETE", None)):
                await refused(404, ask(db, programs.change_program, BOB, method, sent, program_id=id_))
            await refused(404, ask(db, programs.renew_key, BOB, "POST", program_id=id_))
            await refused(400, ask(db, programs.programs, BOB, "POST", {"name": "Claude"}))

            await ask(db, programs.change_program, ANN, "PATCH", {"may_change": True}, program_id=id_)
            _, program = await who_asks(db, with_key(made["key"]))
            assert program.may_change and not program.may_delete

    asyncio.run(run())


def test_access_ends_with_a_new_key_or_taken_away_and_comes_back_reading_only():
    async def run():
        async with database() as db:
            made = await ask(db, programs.programs, ANN, "POST", {"name": "Claude"})
            id_ = str(made["id"])
            renewed = await ask(db, programs.renew_key, ANN, "POST", program_id=id_)
            assert await who_asks(db, with_key(made["key"])) == (None, None)
            await ask(db, programs.change_program, ANN, "PATCH", {"may_delete": True}, program_id=id_)
            await ask(db, programs.change_program, ANN, "DELETE", program_id=id_)
            assert await who_asks(db, with_key(renewed["key"])) == (None, None)
            assert (await ask(db, programs.programs, ANN))["programs"] == []

            again = await ask(db, programs.programs, ANN, "POST", {"name": "Claude"})
            assert again["id"] == made["id"]  # its history stays its own
            _, program = await who_asks(db, with_key(again["key"]))
            assert not program.may_delete
            # Nor does a program outlive the account that made it.
            await db.execute(text("UPDATE userdata.app_user SET disabled = true WHERE id = 1"))
            assert await who_asks(db, with_key(again["key"])) == (None, None)

    asyncio.run(run())


def test_nobody_gives_a_program_a_password():
    async def run():
        async with database() as db:
            made = await ask(db, programs.programs, ANN, "POST", {"name": "Claude"})
            boss = User("1", "Ann", is_admin=True)
            password = {"password": "long enough"}
            await refused(404, ask(db, update_user, boss, "PATCH", password, user_id=str(made["id"])))

    asyncio.run(run())
