"""My layers between computers (userdata/exchange/) on a real PostGIS: three installations,
each its own throwaway database and identity, exchanging sealed messages as files or by the
network's endpoint. Skipped when no database server is reachable (CI)."""

import asyncio
import json
import random
import time
import uuid
from pathlib import Path
from types import SimpleNamespace

import asyncpg  # type: ignore[import-untyped]
import pytest
from sqlalchemy.ext.asyncio import create_async_engine
from starlette.exceptions import HTTPException

from src.fork.userdata import images, installation, layers, news
from src.fork.userdata.exchange import computers, network, to_check
from src.fork.userdata.exchange.links import find_link
from src.fork.userdata.exchange.messages import sealed_message
from src.fork.userdata.schema import ensure_schema
from src.fork.userdata.users import User

SERVER = "postgresql://postgres:postgres@127.0.0.1:5432"
LAYER, ITEM = str(uuid.uuid4()), str(uuid.uuid4())
AT = "2026-12-30T10:00:00Z"


async def admin(sql: str, database: str = "postgres") -> None:
    connection = await asyncpg.connect(f"{SERVER}/{database}", timeout=3)
    try:
        await connection.execute(sql)
    finally:
        await connection.close()


NAMES = ("Ann", "Bob", "Cleo")


def database_of(name: str) -> str:
    return f"oimtest_exchange_{name.lower()}"


@pytest.fixture(scope="module")
def databases():
    """One each, emptied by each test."""

    async def make() -> None:
        for name in NAMES:
            await admin(f"DROP DATABASE IF EXISTS {database_of(name)}")
            await admin(f"CREATE DATABASE {database_of(name)}")
            await admin("CREATE EXTENSION IF NOT EXISTS postgis", database_of(name))

    async def drop() -> None:
        for name in NAMES:
            await admin(f"DROP DATABASE IF EXISTS {database_of(name)}")

    try:
        asyncio.run(admin("SELECT 1"))
    except (OSError, TimeoutError, asyncpg.PostgresError):
        pytest.skip("no database server")
    asyncio.run(make())
    yield
    asyncio.run(drop())


class Computer:
    """An installation: its backend's functions, asked by its one account."""

    def __init__(self, name: str, folder: Path) -> None:
        self.name = name
        self.database = database_of(name)
        self.identity = folder / name / "identity.json"
        self.user = User("1", f"{name}'s user", is_admin=True)

    async def start(self) -> None:
        self.engine = create_async_engine(
            f"{SERVER.replace('postgresql', 'postgresql+asyncpg')}/{self.database}"
        )
        async with self.engine.connect() as db:
            await db.exec_driver_sql("DROP SCHEMA IF EXISTS userdata CASCADE")
            await db.commit()
            await ensure_schema(db)
            await db.exec_driver_sql(
                f"INSERT INTO userdata.app_user (id, name, password_hash) VALUES (1, '{self.name}', '')"
            )
            await db.commit()
        await self.ask(computers.this_computer, {"name": self.name, "address": ""}, "PUT")

    async def stop(self) -> None:
        await self.engine.dispose()

    async def ask(self, endpoint, sent: dict | bytes | None = None, method: str = "GET", **path: str):
        """What an endpoint answers: `sent` is the request's body, `path` its address's parts."""
        installation.IDENTITY_FILE = self.identity

        async def body() -> bytes:
            return sent if isinstance(sent, bytes) else json.dumps(sent).encode()

        async def as_json() -> object:
            return sent

        async with self.engine.connect() as db:
            request = SimpleNamespace(
                scope={"user": self.user, "db_connection": db, "state": {"db_engine": self.engine}},
                body=body,
                json=as_json,
                method=method,
                path_params=path,
                query_params=path,
            )
            response = await endpoint(request)
        assert response.status_code == 200, bytes(response.body).decode()
        content = bytes(response.body)
        return json.loads(content) if response.media_type == "application/json" else content

    async def save(self, op: str, data: dict | None = None, layer: str = LAYER, item: str = ITEM) -> None:
        change = {"op": op, "layer_id": layer, "feature_id": item, "data": data, "made_at": AT}
        await self.ask(layers.save, {"changes": [change], "bases": {}}, "POST")

    async def name_item(self, name: str, **more: object) -> None:
        point = {"type": "Point", "coordinates": [7.75, 48.58]}
        await self.save("feature_update", {"geometry": point, "properties": {"name": name, **more}})

    async def items(self) -> dict[str, dict]:
        """Each item's properties, by id."""
        everything = await self.ask(layers.everything)
        return {f["id"]: f["properties"] for layer in everything["layers"] for f in layer["features"]}

    async def layers(self) -> dict[str, dict]:
        return {layer["id"]: layer for layer in (await self.ask(layers.everything))["layers"]}

    async def id(self) -> str:
        installation.IDENTITY_FILE = self.identity
        return str(installation.installation_id())

    async def share(self, other: "Computer", level: str | None = "modify", layer: str = LAYER) -> None:
        sent = {"computer": await other.id(), "level": level}
        await self.ask(computers.layer_computers, sent, "PUT", layer_id=layer)

    async def send_file(self, other: "Computer") -> dict:
        file = await self.ask(computers.file_for, id=await other.id())
        return await other.ask(computers.open_file, file, "POST")

    async def marks(self) -> list[dict]:
        return (await self.ask(to_check.to_check))["items"]


async def link(one: Computer, other: Computer) -> None:
    for here, there in [(one, other), (other, one)]:
        text = (await there.ask(computers.computers))["me"]["text"]
        await here.ask(computers.computers, {"text": text}, "POST")
        await here.ask(computers.computer, {"confirmed": True}, "PATCH", id=await there.id())


@pytest.fixture
def run(databases, tmp_path, monkeypatch):
    """Runs a test's coroutine with three computers, Ann's having a layer with one item."""
    monkeypatch.setattr(installation, "IDENTITY_FILE", tmp_path)

    async def with_computers(test) -> None:
        three = [Computer(name, tmp_path) for name in NAMES]
        try:
            for each in three:
                await each.start()
            await three[0].save("layer_create", {"name": "Units", "style": {"locked": True}})
            await three[0].name_item("Alpha")
            await test(*three)
        finally:
            for each in three:
                await each.stop()

    return lambda test: asyncio.run(with_computers(test))


def test_a_layer_goes_by_file_and_comes_back_with_only_what_is_new(run):
    async def test(ann: Computer, bob: Computer, _cleo: Computer) -> None:
        await link(ann, bob)
        await ann.share(bob)
        opened = await ann.send_file(bob)
        assert opened == {"from": "Ann", "changes": 2, "to_check": 0, "new_layers": ["Units"]}
        layer = (await bob.layers())[LAYER]
        assert (layer["name"], layer["access"], layer["style"]) == ("Units", "owner", {})
        assert layer["received"] == {"computer": "Ann", "read_only": False}
        assert (await bob.items())[ITEM] == {"name": "Alpha"}

        await bob.name_item("Bravo")
        back = await bob.ask(computers.file_for, id=await ann.id())
        assert (await ann.ask(computers.open_file, back, "POST"))["changes"] == 1
        assert (await ann.items())[ITEM] == {"name": "Bravo"}
        # Its own lock stays; the same file again changes nothing.
        assert (await ann.layers())[LAYER]["style"] == {"locked": True}
        assert (await ann.ask(computers.open_file, back, "POST"))["changes"] == 0
        assert (await bob.send_file(ann))["changes"] == (await ann.send_file(bob))["changes"] == 0
        history = (await ann.ask(layers.history))["changes"]
        assert [change["author"] for change in history] == ["Ann's user"] * 2 + ["Bob's user (Bob)"]
        assert history[-1]["after"]["properties"] == {"name": "Bravo"}

    run(test)


def test_what_both_changed_is_kept_to_check_and_can_be_put_back(run):
    async def test(ann: Computer, bob: Computer, _cleo: Computer) -> None:
        await link(ann, bob)
        await ann.share(bob)
        await ann.send_file(bob)
        await ann.name_item("Bravo", notes="ours")
        await bob.name_item("Charlie", color="red")
        assert (await ann.send_file(bob))["to_check"] == 1
        assert (await bob.send_file(ann))["to_check"] == 1
        merged = {"name": "Charlie", "notes": "ours", "color": "red"}
        assert (await ann.items())[ITEM] == (await bob.items())[ITEM] == merged
        [mark] = await ann.marks()
        assert (mark["field"], mark["kept"], mark["other"]) == ("properties.name", "Charlie", "Bravo")
        assert (mark["kept_by"], mark["other_by"]) == ("Bob's user (Bob)", "Ann's user")

        await ann.ask(to_check.settle, {"put_back": True}, "POST", mark_id=mark["id"])
        assert await ann.marks() == [] and (await ann.items())[ITEM]["name"] == "Bravo"
        assert (await ann.send_file(bob))["to_check"] == 0
        assert (await bob.items())[ITEM]["name"] == "Bravo" and await bob.marks() == []

    run(test)


def test_deleted_on_one_and_changed_on_the_other_it_stays_to_check(run):
    async def test(ann: Computer, bob: Computer, _cleo: Computer) -> None:
        await link(ann, bob)
        await ann.share(bob)
        await ann.send_file(bob)
        await ann.save("feature_delete")
        await bob.name_item("Charlie")
        await ann.send_file(bob)
        await bob.send_file(ann)
        assert (await ann.items())[ITEM] == (await bob.items())[ITEM] == {"name": "Charlie"}
        [mark] = await bob.marks()
        assert (mark["field"], mark["kept_by"]) == ("deleted", "Bob's user")
        await bob.ask(to_check.settle, {"put_back": True}, "POST", mark_id=mark["id"])
        await bob.send_file(ann)
        assert await ann.items() == await bob.items() == {} and await ann.marks() == []

    run(test)


def test_three_in_a_circle_end_the_same_whatever_the_order(run):
    async def test(*three: Computer) -> None:
        ann, bob, cleo = three
        for one, other in [(ann, bob), (bob, cleo), (cleo, ann)]:
            await link(one, other)
            await one.share(other)
            await one.send_file(other)
        chance = random.Random(7)
        items = [ITEM, *(str(uuid.uuid4()) for _ in range(3))]
        for step in range(40):
            who = chance.choice(three)
            if chance.random() < 0.4:
                await who.send_file(chance.choice([each for each in three if each is not who]))
                continue
            item = chance.choice(items)
            if item in await who.items() and chance.random() < 0.2:
                await who.save("feature_delete", item=item)
                continue
            point = {"type": "Point", "coordinates": [chance.randrange(9), 48]}
            named = {"name": f"n{step}", chance.choice(["notes", "color"]): str(step)}
            await who.save("feature_update", {"geometry": point, "properties": named}, item=item)
        for _ in range(2):
            for one, other in [(ann, bob), (bob, cleo), (cleo, ann), (ann, cleo), (cleo, bob), (bob, ann)]:
                await one.send_file(other)
        everything = [await each.ask(layers.everything) for each in three]
        shown = [
            {f["id"]: (f["geometry"], f["properties"]) for f in each["layers"][0]["features"]}
            for each in everything
        ]
        assert shown[0] and shown[0] == shown[1] == shown[2]

    run(test)


def test_a_layer_to_view_only_is_changed_by_nobody_there(run):
    async def test(ann: Computer, bob: Computer, cleo: Computer) -> None:
        await link(ann, bob)
        await link(bob, cleo)
        await ann.share(bob, "view")
        await ann.send_file(bob)
        with pytest.raises(AssertionError, match="view only"):
            await bob.name_item("Bravo")
        # Locking it stays theirs to do; it's passed on to view only too.
        await bob.save("layer_update", {"style": {"locked": True}})
        with pytest.raises(HTTPException):
            await bob.share(cleo, "modify")
        await bob.share(cleo, "view")
        await bob.send_file(cleo)
        assert (await cleo.items())[ITEM] == {"name": "Alpha"}
        # Not shared any more: it's an ordinary layer of theirs, and what they do stays there.
        await ann.share(bob, None)
        await ann.send_file(bob)
        await bob.name_item("Bravo")
        assert (await bob.send_file(ann))["changes"] == 0
        assert (await ann.items())[ITEM] == {"name": "Alpha"}

    run(test)


def test_an_unknown_or_ended_link_reads_and_writes_nothing(run):
    async def test(ann: Computer, bob: Computer, cleo: Computer) -> None:
        await link(ann, bob)
        await ann.share(bob)
        await ann.send_file(bob)
        await bob.name_item("Bravo")
        file = await bob.ask(computers.file_for, id=await ann.id())
        with pytest.raises(HTTPException, match="another computer"):
            await cleo.ask(computers.open_file, file, "POST")
        await ann.ask(computers.computer, None, "DELETE", id=await bob.id())
        for endpoint in (computers.open_file, network.exchange):
            with pytest.raises(HTTPException) as refused:
                await ann.ask(endpoint, file, "POST")
            assert refused.value.status_code == 404
        assert (await ann.items())[ITEM] == {"name": "Alpha"}

    run(test)


def test_a_linked_computer_changes_only_the_layers_shared_with_it(run):
    async def test(ann: Computer, bob: Computer, _cleo: Computer) -> None:
        await link(ann, bob)
        private, moved = str(uuid.uuid4()), str(uuid.uuid4())
        await ann.save("layer_create", {"name": "Private"}, layer=private)
        await ann.share(bob)
        point = {"type": "Point", "coordinates": [1, 2]}
        await ann.save("feature_update", {"geometry": point, "properties": {"name": "Moved"}}, item=moved)
        await ann.send_file(bob)
        # Put in a private layer, it's gone for the other, who no longer changes it.
        await ann.save("feature_update", {"properties": {"name": "Secret"}}, layer=private, item=moved)
        await bob.save("feature_update", {"properties": {"name": "Theirs"}}, item=moved)
        assert (await bob.send_file(ann))["changes"] == 0
        assert (await ann.items())[moved] == {"name": "Secret"}
        file = await ann.send_file(bob)
        assert file["to_check"] == 1 and (await bob.items())[moved] == {"name": "Theirs"}
        assert "Secret" not in json.dumps((await bob.ask(layers.history))["changes"])
        # Shared after all, the item there comes too.
        await ann.share(bob, "modify", private)
        await ann.send_file(bob)
        assert (await bob.layers())[private]["features"][0]["id"] == moved

    run(test)


def test_a_picture_goes_with_its_item_once_and_opens_harmless(run):
    async def test(ann: Computer, bob: Computer, _cleo: Computer) -> None:
        await link(ann, bob)
        await ann.share(bob)
        sent = {"name": "p", "mime": "image/svg+xml", "data": "PHN2Zy8+"}
        picture = (await ann.ask(images.add_image, sent, "POST"))["id"]
        await ann.name_item("Alpha", kind="image", image=picture)
        await ann.send_file(bob)
        assert await bob.ask(images.get_image, image_id=picture) == b"<svg/>"
        await ann.name_item("Bravo", kind="image", image=picture)
        async with ann.engine.connect() as db:
            installation.IDENTITY_FILE = bob.identity
            bobs_id = installation.installation_id()
            installation.IDENTITY_FILE = ann.identity
            link_to_bob = await find_link(db, bobs_id)
            assert link_to_bob
            # They haven't said they have the first change: it comes again, with its picture.
            _, message = await sealed_message(db, link_to_bob, is_file=True)
        assert len(message["changes"]) == 4 and len(message["images"]) == 1

    run(test)


def test_deleting_the_layer_on_one_side_leaves_it_on_the_other(run):
    async def test(ann: Computer, bob: Computer, _cleo: Computer) -> None:
        await link(ann, bob)
        await ann.share(bob)
        await ann.send_file(bob)
        await bob.send_file(ann)
        await bob.save("layer_delete")
        await bob.send_file(ann)
        assert LAYER in await ann.layers()
        assert [each["level"] for each in (await sharing(ann))] == [None]
        await ann.name_item("Bravo")
        await ann.send_file(bob)
        assert LAYER not in await bob.layers()

    async def sharing(computer: Computer) -> list[dict]:
        return (await computer.ask(computers.layer_computers, layer_id=LAYER))["computers"]

    run(test)


def test_by_the_network_a_layer_waits_to_be_accepted(run, monkeypatch):
    monkeypatch.setattr(network, "HOLD", 0.1)

    async def send(one: Computer, other: Computer) -> None:
        """One's message to the other's endpoint, and its answer taken in."""
        others_id = uuid.UUID(await other.id())
        await one.id()
        data, _ = await network.message_for(one.engine, others_id)
        answer = await other.ask(network.exchange, data, "POST")
        await one.id()
        await network.opened(one.engine, answer)

    async def test(ann: Computer, bob: Computer, _cleo: Computer) -> None:
        await link(ann, bob)
        await ann.share(bob)
        await send(ann, bob)
        assert await bob.layers() == {}
        [there] = (await bob.ask(computers.computers))["computers"]
        assert (await bob.ask(to_check.to_check))["offers"] == 1
        assert there["offers"] == [{"id": LAYER, "name": "Units", "level": "modify"}]
        await bob.ask(computers.answer_offer, {"accept": True}, "POST", id=await ann.id(), layer_id=LAYER)
        await send(bob, ann)
        assert (await bob.items())[ITEM] == {"name": "Alpha"}
        await bob.name_item("Bravo")
        await send(ann, bob)
        assert (await ann.items())[ITEM] == {"name": "Bravo"}
        # The open pages hear of what arrived as of any save.
        since = (await ann.ask(layers.everything))["last_change"] - 1
        [heard] = (await ann.ask(news.changes, since=str(since)))["features"]
        assert (heard["properties"]["name"], heard["updated_by"]) == ("Bravo", "Bob's user (Bob)")

    run(test)


def test_a_clock_more_than_a_day_ahead_is_refused(run, monkeypatch):
    async def test(ann: Computer, bob: Computer, _cleo: Computer) -> None:
        await link(ann, bob)
        await ann.share(bob)
        file = await ann.ask(computers.file_for, id=await bob.id())
        real = time.time_ns
        monkeypatch.setattr(time, "time_ns", lambda: real() - 25 * 3600 * 10**9)
        with pytest.raises(HTTPException, match="ahead"):
            await bob.ask(computers.open_file, file, "POST")

    run(test)
