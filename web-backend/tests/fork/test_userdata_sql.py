"""My layers' saves on a real PostGIS (userdata/layers.py, news.py, changes.py): a throwaway
database ("oimtest_userdata", on the project's database server, made and dropped here) with
two accounts. Skipped when no database server is reachable (CI)."""

import asyncio
import json
import uuid
from functools import partial
from types import SimpleNamespace

import asyncpg  # type: ignore[import-untyped]
import pytest
from sqlalchemy.ext.asyncio import create_async_engine
from starlette.exceptions import HTTPException

from src.fork.userdata import events, installation, layers, schema, situations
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

    async def ask(self, endpoint, user: User, sent: dict | None = None, **path: str) -> dict:
        """What an endpoint gives: `sent` is a request's body, `path` its address's parts."""

        async def body() -> dict:
            return sent or {}

        async with self.engine.connect() as db:
            request = SimpleNamespace(
                scope={"user": user, "db_connection": db},
                json=body,
                method="POST" if sent else "GET",
                path_params=path,
                query_params=path,
            )
            response = await endpoint(request)
        return json.loads(bytes(response.body))


@pytest.fixture
def run(tmp_path, monkeypatch):
    """Runs a test's coroutine with a Server on a database of its own."""

    monkeypatch.setattr(installation, "IDENTITY_FILE", tmp_path / "identity.json")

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


def test_what_the_database_cannot_hold_is_refused_by_its_place(run):
    async def test(server: Server) -> None:
        broken = item("feature_create", str(uuid.uuid4()))
        broken["data"]["geometry"] = {"type": "Point", "coordinates": ["here"]}
        nowhere = item("feature_create", str(uuid.uuid4())) | {"layer_id": str(uuid.uuid4())}
        for change in (broken, nowhere):
            status, answer = await server.save(ANN, [item("feature_update"), change])
            assert (status, answer["change"]) == (400, 1)
        assert (await look(server.engine, ANN, 0)).last == 2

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


def test_the_history_since_a_change_with_your_access(run):
    async def test(server: Server) -> None:
        await server.save(ANN, [item("feature_update", name="Bravo")])
        everything = await server.ask(layers.history, ANN)
        assert [change["id"] for change in everything["changes"]] == [1, 2, 3]
        assert everything["access"] == {LAYER: "owner"}
        since = await server.ask(layers.history, ANN, since="2")
        assert [change["after"]["properties"]["name"] for change in since["changes"]] == ["Bravo"]
        assert await server.ask(layers.history, BOB) == {"changes": [], "access": {}}

    run(test)


def test_a_situation_is_renamed_put_aside_and_brought_back_never_deleted(run):
    async def test(server: Server) -> None:
        asked = {"name": " Noon ", "layers": [LAYER], "change_id": 1, "moment": "2026-12-29T12:00:00+00:00"}
        noon = await server.ask(situations.situations, ANN, asked)
        assert (noon["name"], noon["change_id"], noon["moment"]) == ("Noon", 1, asked["moment"])
        now = await server.ask(situations.situations, ANN, {"name": "Now", "layers": [LAYER]})
        assert now["change_id"] == 2 and now["moment"] is None and now["at"]

        noon_id = str(noon["id"])
        change = {"name": "Midday", "removed": True}
        aside = await server.ask(situations.change_situation, ANN, change, situation_id=noon_id)
        assert (aside["name"], aside["author"], aside["removed_by"]) == ("Midday", "Ann", "Ann")
        listed = (await server.ask(situations.situations, ANN))["situations"]
        assert [bool(each["removed_at"]) for each in listed] == [True, False]
        back = await server.ask(situations.change_situation, ANN, {"removed": False}, situation_id=noon_id)
        assert back["removed_at"] is None and back["removed_by"] is None

    run(test)


def test_a_situation_is_seen_with_its_layers_and_changed_by_who_may(run):
    async def test(server: Server) -> None:
        noon = await server.ask(situations.situations, ANN, {"name": "Noon", "layers": [LAYER]})
        rename = partial(
            server.ask, situations.change_situation, BOB, {"name": "Mine"}, situation_id=str(noon["id"])
        )
        with pytest.raises(HTTPException) as unseen:
            await rename()
        assert unseen.value.status_code == 404
        async with server.engine.begin() as db:
            await db.exec_driver_sql(f"INSERT INTO userdata.layer_access VALUES ('{LAYER}', 2, 'modify')")
        seen = (await server.ask(situations.situations, BOB))["situations"]
        assert [each["may_change"] for each in seen] == [False]
        with pytest.raises(HTTPException) as refused:
            await rename()
        assert refused.value.status_code == 403

    run(test)


def test_a_situation_needs_a_change_there_is_and_layers_you_see(run):
    wrongs: list[dict] = [
        {"change_id": 99},
        {"change_id": "2"},
        {"moment": "noon"},
        {"layers": []},
        {"name": " "},
    ]

    async def test(server: Server) -> None:
        for wrong in wrongs:
            asked = {"name": "Noon", "layers": [LAYER], **wrong}
            with pytest.raises(HTTPException) as refused:
                await server.ask(situations.situations, ANN, asked)
            assert refused.value.status_code == 400

    run(test)


def test_a_change_says_where_it_was_made_and_its_number_there(run):
    async def test(server: Server) -> None:
        async with server.engine.connect() as db:
            rows = (await db.exec_driver_sql("SELECT id, origin, origin_number FROM userdata.change")).all()
        assert [(r.origin_number, r.origin) for r in rows] == [
            (1, installation.installation_id()),
            (2, installation.installation_id()),
        ]

    run(test)


def test_the_changes_from_before_origins_get_one_of_their_own(run, monkeypatch):
    async def test(server: Server) -> None:
        newest = schema.MIGRATIONS
        before = [migration for migration in newest if migration[0] < 10]
        async with server.engine.connect() as db:
            await db.exec_driver_sql("DROP SCHEMA userdata CASCADE")
            monkeypatch.setattr(schema, "MIGRATIONS", before)
            await schema.ensure_schema(db)
            for saved_at in ("2026-01-02", "2026-01-01"):
                await db.exec_driver_sql(f"INSERT INTO userdata.save (saved_at) VALUES ('{saved_at}')")
            await db.exec_driver_sql(
                f"""INSERT INTO userdata.change (save_id, op, layer_id, made_at)
                    SELECT save, 'layer_create', '{LAYER}', now() FROM unnest(ARRAY[1, 1, 2]) AS save"""
            )
            await db.commit()
            monkeypatch.setattr(schema, "MIGRATIONS", newest)
            await schema.ensure_schema(db)
            columns = "id, origin, origin_number, stamp"
            rows = (await db.exec_driver_sql(f"SELECT {columns} FROM userdata.change ORDER BY id")).all()
        assert [r.origin_number for r in rows] == [r.id for r in rows] == [1, 2, 3]
        assert len({r.origin for r in rows}) == 1 and rows[0].origin != installation.installation_id()
        # In the log's order, even when the clock went back.
        assert rows[0].stamp < rows[1].stamp < rows[2].stamp

    run(test)


def test_accounts_that_differ_by_their_capitals_are_told_apart(run, monkeypatch):
    async def test(server: Server) -> None:
        newest = schema.MIGRATIONS
        async with server.engine.connect() as db:
            await db.exec_driver_sql("DROP SCHEMA userdata CASCADE")
            monkeypatch.setattr(schema, "MIGRATIONS", [each for each in newest if each[0] < 14])
            await schema.ensure_schema(db)
            await db.exec_driver_sql(
                """INSERT INTO userdata.app_user (id, name, password_hash)
                   VALUES (1, 'ann', ''), (2, 'Ann', ''), (3, 'Bob', '')"""
            )
            await db.commit()
            monkeypatch.setattr(schema, "MIGRATIONS", newest)
            await schema.ensure_schema(db)
            names = await db.exec_driver_sql("SELECT name FROM userdata.app_user ORDER BY id")
            assert list(names.scalars()) == ["ann", "Ann (2)", "Bob"]

    run(test)
