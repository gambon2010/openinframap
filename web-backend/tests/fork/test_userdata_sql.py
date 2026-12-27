"""My layers' saves on a real PostGIS (userdata/layers.py, news.py, changes.py): a throwaway
database ("oimtest_userdata", on the project's database server, made and dropped here) with
two accounts. Skipped when no database server is reachable (CI)."""

import asyncio
import json
import uuid
from types import SimpleNamespace

import asyncpg  # type: ignore[import-untyped]
import pytest
from sqlalchemy.ext.asyncio import create_async_engine

from src.fork.userdata import events, layers
from src.fork.userdata.events import look, told
from src.fork.userdata.presence import Presence, Selected
from src.fork.userdata.schema import ensure_schema
from src.fork.userdata.users import User

NAME = "oimtest_userdata"
SERVER = "postgresql://postgres:postgres@127.0.0.1:5432"
ANN, BOB = User("1", "Ann"), User("2", "Bob")
LAYER, ITEM = str(uuid.uuid4()), str(uuid.uuid4())
AT = "2026-12-27T10:00:00Z"


async def admin(sql: str) -> None:
    connection = await asyncpg.connect(f"{SERVER}/postgres", timeout=3)
    try:
        await connection.execute(sql)
    finally:
        await connection.close()


def item(op: str, item_id: str = ITEM, name: str = "Alpha") -> dict:
    data = {"geometry": {"type": "Point", "coordinates": [7.75, 48.58]}, "properties": {"name": name}}
    return {"op": op, "layer_id": LAYER, "feature_id": item_id, "data": data, "made_at": AT}


class Server:
    """The backend's functions, asked as someone, each request on a connection of its own."""

    def __init__(self, engine) -> None:
        self.engine = engine

    async def save(self, user: User, changes: list[dict], since: int = 0, **bases: int) -> tuple[int, dict]:
        keys = {"layer": f"layer:{LAYER}", "item": f"feature:{ITEM}"}

        async def body() -> dict:
            versions = {keys[key]: version for key, version in bases.items()}
            return {"changes": changes, "bases": versions, "since": since}

        async with self.engine.connect() as db:
            request = SimpleNamespace(scope={"user": user, "db_connection": db}, json=body)
            response = await layers.save(request)  # type: ignore[arg-type]
        return response.status_code, json.loads(bytes(response.body))


@pytest.fixture
def run():
    """Runs a test's coroutine with a Server on a database of its own."""

    async def with_server(test) -> None:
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
            made = {"op": "layer_create", "layer_id": LAYER, "data": {"name": "Units"}, "made_at": AT}
            server = Server(engine)
            assert (await server.save(ANN, [made, item("feature_create")]))[0] == 200
            await test(server)
        finally:
            await engine.dispose()
            await admin(f"DROP DATABASE IF EXISTS {NAME}")

    try:
        asyncio.run(admin("SELECT 1"))
    except (OSError, TimeoutError, asyncpg.PostgresError):
        pytest.skip("no database server")
    return lambda test: asyncio.run(with_server(test))


def test_a_save_gives_what_is_new_since_the_page_last_heard(run):
    async def test(server: Server) -> None:
        status, news = await server.save(ANN, [item("feature_update", name="Bravo")], since=2, item=1)
        assert status == 200 and news["last"] == 3
        assert [(f["properties"]["name"], f["version"], f["layer_id"]) for f in news["features"]] == [
            ("Bravo", 2, LAYER)
        ]
        assert news["gone_layers"] == [] and news["gone_features"] == []
        _, news = await server.save(ANN, [item("feature_delete")], since=3, item=2)
        assert news["gone_features"] == [{"id": ITEM, "by": "Ann"}]

    run(test)


def test_what_was_deleted_can_be_made_again_and_only_the_latest_version_changed(run):
    async def test(server: Server) -> None:
        assert (await server.save(ANN, [item("feature_update")], item=7))[0] == 409
        await server.save(ANN, [item("feature_delete")], item=1)
        assert (await server.save(ANN, [item("feature_update")], item=1))[0] == 409
        assert (await server.save(ANN, [item("feature_create")], item=0))[0] == 200

    run(test)


def test_a_layer_made_again_comes_with_the_items_it_had(run):
    async def test(server: Server) -> None:
        gone = {"op": "layer_delete", "layer_id": LAYER, "made_at": AT}
        _, news = await server.save(ANN, [gone], since=2)
        assert news["gone_layers"] == [LAYER] and news["features"] == []
        _, news = await server.save(ANN, [{**gone, "op": "layer_create", "data": {}}], since=3, layer=0)
        assert [f["id"] for f in news["features"]] == [ITEM]

    run(test)


def test_a_change_refused_is_said_by_its_place_and_nothing_is_saved(run):
    async def test(server: Server) -> None:
        own = {"op": "layer_create", "layer_id": str(uuid.uuid4()), "data": {}, "made_at": AT}
        status, answer = await server.save(BOB, [own, item("feature_update")])
        assert status == 403 and answer["change"] == 1
        now = await look(server.engine, BOB, 0)
        assert now.last == 2 and now.seen == {}

    run(test)


def test_saves_at_the_same_moment_are_heard_of_in_order(run):
    async def test(server: Server) -> None:
        async def follow(heard: list[int]) -> None:
            since = 2
            while since < 42:
                now = await look(server.engine, ANN, since)
                if now.changed:
                    async with server.engine.connect() as db:
                        rows = await db.exec_driver_sql(
                            f"SELECT id FROM userdata.change WHERE id > {since} AND id <= {now.last}"
                        )
                        heard.extend(r.id for r in rows)
                since = now.last

        heard: list[int] = []
        saves = [server.save(ANN, [item("feature_create", str(uuid.uuid4()))]) for _ in range(40)]
        await asyncio.gather(follow(heard), *saves)
        assert sorted(heard) == list(range(3, 43))

    run(test)


def test_people_are_seen_once_they_share_a_layer(run, monkeypatch):
    here = Presence()
    monkeypatch.setattr(events, "presence", here)

    async def test(server: Server) -> None:
        here.say(ANN, "page", (Selected(LAYER, ITEM),))
        here.point(ANN, 7.75, 48.58)
        now = await look(server.engine, BOB, 0)
        assert now.people == [] and now.points == []
        async with server.engine.begin() as db:
            await db.exec_driver_sql(
                f"INSERT INTO userdata.layer_access (layer_id, user_id, level) VALUES ('{LAYER}', 2, 'view')"
            )
        now = await look(server.engine, BOB, 0)
        selected = [{"layer": LAYER, "item": ITEM}]
        assert now.people == [{"id": "1", "name": "Ann", "selected": selected}]
        assert [point.lon for point in now.points] == [7.75]
        assert (await look(server.engine, BOB, 0, here.last_point)).points == []

    run(test)


def test_a_layer_you_make_is_only_a_change_one_shared_with_you_is_access(run):
    def kinds(before: events.Look, now: events.Look) -> list[str]:
        return [each.split("event: ")[1].split("\n")[0] for each in told(before, now)]

    async def test(server: Server) -> None:
        anns, bobs = await look(server.engine, ANN, 2), await look(server.engine, BOB, 2)
        own = str(uuid.uuid4())
        await server.save(ANN, [{"op": "layer_create", "layer_id": own, "data": {}, "made_at": AT}])
        async with server.engine.begin() as db:
            await db.exec_driver_sql(
                f"INSERT INTO userdata.layer_access (layer_id, user_id, level) VALUES ('{own}', 2, 'view')"
            )
        assert kinds(anns, await look(server.engine, ANN, anns.last)) == ["changes"]
        shared = await look(server.engine, BOB, bobs.last)
        assert kinds(bobs, shared) == ["changes", "access"]
        async with server.engine.begin() as db:
            await db.exec_driver_sql("DELETE FROM userdata.layer_access")
        assert kinds(shared, await look(server.engine, BOB, shared.last)) == ["access"]

    run(test)
