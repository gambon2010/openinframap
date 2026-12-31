"""The AI programs' tools on the user's layers (ai/layers.py) on a real PostGIS: a throwaway
database ("oimtest_ai_layers") with Ann, who made the program, and two layers of hers. Skipped when no
database server is reachable (CI)."""

import asyncio
import uuid

import asyncpg  # type: ignore[import-untyped]
import pytest
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import create_async_engine

from src.fork.ai.layers import ItemChange, LayerChanges, NewItem, change_layers, my_layers, new_item
from src.fork.ai.refusal import Refused
from src.fork.auth.programs import Program
from src.fork.userdata import installation
from src.fork.userdata.layers import apply_all
from src.fork.userdata.news import features_json, visible_layers
from src.fork.userdata.schema import ensure_schema
from src.fork.userdata.users import User

NAME = "oimtest_ai_layers"
SERVER = "postgresql://postgres:postgres@127.0.0.1:5432"
ANN = User("1", "Ann")
SHARED, VIEWED, PRIVATE = (str(uuid.uuid4()) for _ in range(3))
ITEM = str(uuid.uuid4())
POST = NewItem(shape="point", points=[(48.6, 7.7)], name="Post")
HALF_A_LINE = NewItem(shape="line", points=[(48.6, 7.7)], name="Line")


def program(**rights: bool) -> Program:
    allowed = {"may_read": True, "may_change": True, "may_delete": False, **rights}
    return Program(User("2", "Claude"), made_by=1, **allowed)


async def fill(db) -> None:
    await db.exec_driver_sql("CREATE EXTENSION postgis")
    await ensure_schema(db)
    await db.exec_driver_sql(
        """INSERT INTO userdata.app_user (id, name, password_hash)
           VALUES (1, 'Ann', ''), (2, 'Claude', 'program')"""
    )
    made = [
        {"op": "layer_create", "layer_id": layer, "data": {"name": name}}
        for layer, name in ((SHARED, "Units"), (VIEWED, "Plans"), (PRIVATE, "Private"))
    ]
    data = {
        "geometry": {"type": "Point", "coordinates": [7.75, 48.58]},
        "properties": {"kind": "marker", "name": "Alpha", "size": 2},
    }
    made.append({"op": "feature_create", "layer_id": SHARED, "feature_id": ITEM, "data": data})
    await apply_all(db, ANN, made, None)
    await db.exec_driver_sql(
        f"""INSERT INTO userdata.layer_access (layer_id, user_id, level)
            VALUES ('{SHARED}', 2, 'modify'), ('{VIEWED}', 2, 'view')"""
    )
    await db.commit()


@pytest.fixture
def run(tmp_path, monkeypatch):
    """Runs a test's coroutine with a connection to a database of its own."""
    monkeypatch.setattr(installation, "IDENTITY_FILE", tmp_path / "identity.json")

    async def with_database(test) -> None:
        try:
            server = await asyncpg.connect(f"{SERVER}/postgres", timeout=3)
        except (OSError, TimeoutError, asyncpg.PostgresError):
            pytest.skip("no database server")
        await server.execute(f"DROP DATABASE IF EXISTS {NAME}")
        await server.execute(f"CREATE DATABASE {NAME}")
        engine = create_async_engine(f"{SERVER.replace('postgresql', 'postgresql+asyncpg')}/{NAME}")
        try:
            async with engine.connect() as db:
                await fill(db)
                await test(db)
        finally:
            await engine.dispose()
            await server.execute(f"DROP DATABASE {NAME}")
            await server.close()

    return lambda test: asyncio.run(with_database(test))


def test_it_sees_the_layers_shared_with_it_and_their_items(run):
    async def test(db) -> None:
        found = await my_layers(db, program(), None, 50)
        assert [(layer["name"], layer["can_change"]) for layer in found["layers"]] == [
            ("Units", True),
            ("Plans", False),
        ]
        items = await my_layers(db, program(), "units", 50)
        assert items["items"] == [{"id": ITEM, "kind": "marker", "name": "Alpha", "point": [48.58, 7.75]}]
        with pytest.raises(Refused, match="No layer"):
            await my_layers(db, program(), PRIVATE, 50)

    run(test)


def test_items_are_added_and_changed_as_the_app_makes_them(run):
    async def test(db) -> None:
        corners = [(48.5, 7.7), (48.6, 7.7), (48.6, 7.8)]
        asked = LayerChanges(
            layer="Units",
            add=[
                NewItem(shape="point", points=[(48.65, 7.75)], name="Poste", color="#ff0000"),
                NewItem(shape="point", points=[(48.66, 7.76)], name="1st", symbol="SFGPUCI----D---"),
                NewItem(shape="area", points=corners, name="Zone"),
            ],
            change=[ItemChange(id=ITEM, note="Moved", point=(48.6, 7.8))],
        )
        done = await change_layers(db, program(), asked)
        assert len(done["added"]) == 3 and done["changed"] == 1
        items = {item["id"]: item for item in await features_json(db, [SHARED])}
        marker, symbol, area = (items[added] for added in done["added"])
        assert marker["properties"] == {"kind": "marker", "name": "Poste", "color": "#ff0000"}
        assert marker["geometry"]["coordinates"] == [7.75, 48.65]
        assert symbol["properties"] == {"kind": "symbol", "sidc": "SFGPUCI----D---", "name": "1st"}
        ring = area["geometry"]["coordinates"][0]
        assert len(ring) == 4 and ring[0] == ring[-1] == [7.7, 48.5]
        # What isn't said stays as it was.
        assert items[ITEM]["properties"] == {"kind": "marker", "name": "Alpha", "size": 2, "notes": "Moved"}
        assert items[ITEM]["updated_by"] == "Claude"

    run(test)


def test_a_new_layer_is_its_makers_and_the_program_may_change_it(run):
    async def test(db) -> None:
        asked = LayerChanges(new_layer="Substations", add=[POST])
        made = (await change_layers(db, program(), asked))["layer"]
        assert (await visible_layers(db, ANN))[made] == "owner"
        assert (await visible_layers(db, program().user))[made] == "modify"

    run(test)


@pytest.mark.parametrize(
    "asked, why",
    [
        (LayerChanges(layer="Plans", add=[POST]), "can't be changed"),
        (LayerChanges(layer="Private", add=[POST]), "No layer"),
        (LayerChanges(layer="Units", delete=[ITEM]), "hasn't allowed this program to delete"),
        (LayerChanges(layer="Units", new_layer="Other"), "not both"),
        (LayerChanges(layer="Units"), "Nothing to change"),
        (LayerChanges(layer="Units", add=[POST] * 201), "at most 200"),
        (LayerChanges(layer="Units", add=[POST, HALF_A_LINE]), "can't make one line"),
        (LayerChanges(layer="Units", change=[ItemChange(id="other", name="X")]), "No item"),
    ],
)
def test_what_it_may_not_do_changes_nothing(run, asked, why):
    async def test(db) -> None:
        with pytest.raises(Refused, match=why):
            await change_layers(db, program(), asked)
        await db.rollback()
        (item,) = await features_json(db, [SHARED, VIEWED, PRIVATE])
        assert item["version"] == 1

    run(test)


def test_it_deletes_only_with_the_right_and_never_whats_locked(run):
    async def test(db) -> None:
        allowed = program(may_delete=True)
        lock = {"locked": True, "kind": "marker"}
        change = {
            "op": "feature_update",
            "layer_id": SHARED,
            "feature_id": ITEM,
            "data": {"properties": lock},
        }
        await apply_all(db, ANN, [change], None)
        with pytest.raises(Refused, match="is locked"):
            await change_layers(db, allowed, LayerChanges(layer="Units", delete=[ITEM]))
        change["data"] = {"properties": {"kind": "marker"}}
        await apply_all(db, ANN, [change], None)
        await change_layers(db, allowed, LayerChanges(layer="Units", delete=[ITEM]))
        assert await features_json(db, [SHARED]) == []

    run(test)


@pytest.mark.parametrize("made_up", ["GEGFN----XXXXX", "hospital", "SFGP"])
def test_a_made_up_symbol_is_refused(made_up):
    with pytest.raises(ValidationError):
        NewItem(shape="point", points=[(48.66, 7.76)], name="1st", symbol=made_up)


@pytest.mark.parametrize("shape, count", [("point", 2), ("line", 1), ("area", 2)])
def test_a_shape_with_the_wrong_number_of_points_is_refused(shape, count):
    with pytest.raises(Refused, match="Nothing was changed"):
        new_item(NewItem(shape=shape, points=[(48.66, 7.76)] * count, name="Zone"))
