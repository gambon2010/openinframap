"""src/fork/satellite_dates/places.py on a real PostgreSQL: a throwaway database
("oimtest_satellite"), made and dropped here. Skipped when no server is reachable (CI)."""

import asyncio
from datetime import date

import asyncpg  # type: ignore[import-untyped]
import pytest
from sqlalchemy.ext.asyncio import AsyncConnection, create_async_engine

from src.fork.satellite_dates import places
from src.fork.satellite_dates.squares import Area
from src.fork.userdata.schema import ensure_schema
from src.fork.userdata.users import User

NAME = "oimtest_satellite"
SERVER = "postgresql://postgres:postgres@127.0.0.1:5432"
ANN, BOB, ADMIN = User("1", "Ann"), User("2", "Bob"), User("3", "Root", is_admin=True)
PORT = Area(2136, 1413, 1)
JUNE, JULY = date(2026, 6, 1), date(2026, 7, 1)


async def admin(sql: str) -> None:
    connection = await asyncpg.connect(f"{SERVER}/postgres", timeout=3)
    try:
        await connection.execute(sql)
    finally:
        await connection.close()


async def on_a_database(test) -> None:
    await admin(f"DROP DATABASE IF EXISTS {NAME}")
    await admin(f"CREATE DATABASE {NAME}")
    engine = create_async_engine(f"{SERVER.replace('postgresql', 'postgresql+asyncpg')}/{NAME}")
    try:
        async with engine.connect() as db:
            await db.exec_driver_sql("CREATE EXTENSION IF NOT EXISTS postgis")
            await db.commit()
            await ensure_schema(db)
            await db.exec_driver_sql(
                """INSERT INTO userdata.app_user (id, name, password_hash)
                   VALUES (1, 'Ann', ''), (2, 'Bob', '')"""
            )
            await db.commit()
            await test(db)
    finally:
        await engine.dispose()
        await admin(f"DROP DATABASE IF EXISTS {NAME}")


def test_a_place_is_shared_and_whoever_made_it_deletes_it():
    async def test(db: AsyncConnection) -> None:
        made = await places.make_place(db, ANN, "Port", PORT)
        # The same squares again: the same place, still Ann's.
        assert await places.make_place(db, BOB, "Harbour", PORT) == made
        await places.add_days(db, made, [JULY])
        await places.add_days(db, made, [JUNE, JULY])
        await places.rename(db, made, "Port du Rhin")
        (place,) = await places.all_places(db)
        assert (place.name, place.days) == ("Port du Rhin", (JUNE, JULY))
        assert [places.may_delete(user, place) for user in (ANN, BOB, ADMIN)] == [True, False, True]
        await places.remove_day(db, made, JUNE)
        assert (await places.place(db, made)).days == (JULY,)
        assert await places.commune_at(db, PORT) is None  # no communes in this database
        await places.delete_place(db, made)
        assert await places.all_places(db) == []

    try:
        asyncio.run(admin("SELECT 1"))
    except (OSError, asyncpg.PostgresError, TimeoutError):
        pytest.skip("No database server")
    asyncio.run(on_a_database(test))
