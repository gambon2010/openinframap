"""Fork: the AI programs' tools `my_layers` and `change_layers`: the user's own layers, seen
and changed through the rules and the history everyone's changes go through
(../userdata/access.py, changes.py)."""

import uuid
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..auth.programs import Program
from ..userdata.bell import bell
from ..userdata.changes import one_at_a_time
from ..userdata.layers import apply_all
from ..userdata.news import features_json, layers_json, visible_layers
from .refusal import Refused

MOST_CHANGED = 200
MOST_POINTS = 10_000
# How many points each shape takes, at least and at most.
POINTS_OF = {"point": (1, 1), "line": (2, MOST_POINTS), "area": (3, MOST_POINTS)}
NOTE_IN_HISTORY = "By an AI program"

# A MIL-STD-2525C code: its scheme, whose it is, where it moves, present or planned, then what it is.
SYMBOL_CODE = r"^[SGWIOE][PUAFNSHGWMDLJKO*-][A-Z*-][APCDXF*-][A-Z0-9*-]{6,11}$"

Point = tuple[Annotated[float, Field(ge=-90, le=90)], Annotated[float, Field(ge=-180, le=180)]]


class Looks(BaseModel):
    """What an item says and how it looks: what's left out stays as it is."""

    name: str | None = None
    note: str | None = None
    color: Annotated[str | None, Field(pattern="^#[0-9a-fA-F]{6}$")] = None


class NewItem(Looks):
    """A marker (or a military symbol) at a point, a line, or an area."""

    # Required, not "one of point, line or area": some model servers have a model write the
    # fields in the order of the schema, the required ones first, and what it skips is lost.
    shape: Literal["point", "line", "area"]
    points: Annotated[list[Point], Field(min_length=1, description="[lat, lon] each: an area by its corners")]
    name: Annotated[str, Field(description="written on the map")]
    symbol: Annotated[
        str | None,
        Field(
            pattern=SYMBOL_CODE,
            description="MIL-STD-2525C code. Only when the user asks for a military symbol: without it,"
            " a point is a plain marker",
        ),
    ] = None


class ItemChange(Looks):
    id: str
    point: Annotated[Point | None, Field(description="moves a marker or symbol")] = None


async def layers_seen(database: AsyncConnection, program: Program) -> list[dict]:
    seen = await visible_layers(database, program.user)
    return await layers_json(database, seen, list(seen))


async def my_layers(database: AsyncConnection, program: Program, asked: str | None, limit: int) -> dict:
    """The layers shared with the program; one's items, if asked for."""
    layers = await layers_seen(database, program)
    if asked is None:
        return {
            "layers": [
                {"id": each["id"], "name": each["name"], "can_change": can_change(each)} for each in layers
            ]
        }
    layer = the_layer(layers, asked)
    items = await features_json(database, [layer["id"]])
    return {"layer": layer["name"], "total": len(items), "items": [item_said(item) for item in items[:limit]]}


def can_change(layer: dict) -> bool:
    received = layer["received"]
    read_only = bool(received and received["read_only"])
    return layer["access"] != "view" and not read_only and not layer["style"].get("locked")


def the_layer(layers: list[dict], asked: str) -> dict:
    """The layer of this id or name."""
    found = [layer for layer in layers if asked in (layer["id"], layer["name"])]
    found = found or [layer for layer in layers if layer["name"].lower() == asked.lower()]
    if not found:
        raise Refused(f'No layer "{asked}" is shared with this program. my_layers lists those that are.')
    if len(found) > 1:
        raise Refused(f'Several layers are called "{asked}": give the id.')
    return found[0]


def item_said(item: dict) -> dict:
    """An item, briefly: its kind, what it says, where it is ([lat, lon]; of a line or an
    area, its first point)."""
    properties, coordinates = item["properties"], item["geometry"]["coordinates"]
    while isinstance(coordinates[0], list):
        coordinates = coordinates[0]
    said = {
        "id": item["id"],
        "kind": properties.get("kind"),
        "name": properties.get("name"),
        "note": properties.get("notes"),
        "point": [round(coordinates[1], 5), round(coordinates[0], 5)],
    }
    return {key: value for key, value in said.items() if value}


class LayerChanges(BaseModel):
    """What's asked of one layer: one there is, or a new one."""

    layer: str | None = None
    new_layer: str | None = None
    add: list[NewItem] = []
    change: list[ItemChange] = []
    delete: list[str] = []


async def change_layers(database: AsyncConnection, program: Program, asked: LayerChanges) -> dict:
    """All of it, or nothing."""
    check_asked(program, asked)
    await one_at_a_time(database)
    if asked.new_layer:
        layer_id = str(uuid.uuid4())
        changes = [change("layer_create", layer_id, data={"name": asked.new_layer, "style": {}})]
    else:
        layer = the_layer(await layers_seen(database, program), asked.layer or "")
        if not can_change(layer):
            raise Refused(f"\"{layer['name']}\" can't be changed: it's locked, or shared to view only.")
        layer_id, changes = layer["id"], []
    items = {item["id"]: item for item in await features_json(database, [layer_id])}
    added = [change("feature_create", layer_id, str(uuid.uuid4()), new_item(item)) for item in asked.add]
    changes += added
    changes += [
        change("feature_update", layer_id, item.id, changed(the_item(items, item.id), item))
        for item in asked.change
    ]
    changes += [change("feature_delete", layer_id, the_item(items, item)["id"]) for item in asked.delete]
    await apply_all(database, program.user, changes, NOTE_IN_HISTORY)
    if asked.new_layer:
        await give_to_maker(database, layer_id, program.made_by)
    await database.commit()
    bell.ring()
    return {
        "layer": layer_id,
        "added": [each["feature_id"] for each in added],
        "changed": len(asked.change),
        "deleted": len(asked.delete),
    }


def check_asked(program: Program, asked: LayerChanges) -> None:
    if bool(asked.layer) == bool(asked.new_layer):
        raise Refused("Give layer (one there is) or new_layer (a name), not both.")
    if asked.delete and not program.may_delete:
        raise Refused(
            "The map's user hasn't allowed this program to delete items. Nothing was changed."
            " To correct an item, use change with its id."
        )
    count = len(asked.add) + len(asked.change) + len(asked.delete)
    if count > MOST_CHANGED:
        raise Refused(f"{count} items: at most {MOST_CHANGED} at a time. Nothing was changed.")
    if not count and not asked.new_layer:
        raise Refused("Nothing to change: give add, change or delete.")


def change(op: str, layer_id: str, item_id: str | None = None, data: dict | None = None) -> dict:
    """A change as the browser sends one (userdata/changes.py)."""
    return {"op": op, "layer_id": layer_id, "feature_id": item_id, "data": data or {}}


def the_item(items: dict[str, dict], item_id: str) -> dict:
    item = items.get(item_id)
    if item is None:
        raise Refused(f"No item {item_id} in that layer. Nothing was changed.")
    if item["properties"].get("locked"):
        raise Refused(f"Item {item_id} is locked. Nothing was changed.")
    return item


def said_of(looks: Looks) -> dict:
    """What an item says, by the app's names for it."""
    said = {"name": looks.name, "notes": looks.note, "color": looks.color}
    return {key: value for key, value in said.items() if value is not None}


def new_item(item: NewItem) -> dict:
    check_shape(item)
    points = [lon_lat(point) for point in item.points]
    kind: dict[str, str] = {"kind": "marker" if item.shape == "point" else "drawing"}
    if item.symbol:
        kind = {"kind": "symbol", "sidc": item.symbol}
    return {"geometry": geometry_of(item.shape, points), "properties": {**kind, **said_of(item)}}


def check_shape(item: NewItem) -> None:
    fewest, most = POINTS_OF[item.shape]
    if not fewest <= len(item.points) <= most:
        raise Refused(f"{len(item.points)} points can't make one {item.shape}. Nothing was changed.")
    if item.symbol and item.shape != "point":
        raise Refused("A military symbol goes on a point. Nothing was changed.")


def geometry_of(shape: str, points: list[list[float]]) -> dict[str, Any]:
    if shape == "point":
        return {"type": "Point", "coordinates": points[0]}
    if shape == "line":
        return {"type": "LineString", "coordinates": points}
    closed = points if points[0] == points[-1] else [*points, points[0]]
    return {"type": "Polygon", "coordinates": [closed]}


def changed(item: dict, wanted: ItemChange) -> dict:
    geometry = item["geometry"]
    if wanted.point:
        if geometry["type"] != "Point":
            raise Refused(f"Item {wanted.id} isn't a point: it can't be moved here. Nothing was changed.")
        geometry = {"type": "Point", "coordinates": lon_lat(wanted.point)}
    return {"geometry": geometry, "properties": {**item["properties"], **said_of(wanted)}}


def lon_lat(point: Point) -> list[float]:
    return [point[1], point[0]]


async def give_to_maker(database: AsyncConnection, layer_id: str, made_by: int) -> None:
    """A layer a program makes belongs to whoever added the program, who can then share or
    delete it, the program removed or not; the program may change it."""
    names = {"layer": uuid.UUID(layer_id), "maker": made_by}
    keep_access = """INSERT INTO userdata.layer_access (layer_id, user_id, level)
                     SELECT id, owner_id, 'modify' FROM userdata.layer WHERE id = :layer"""
    await database.execute(text(keep_access), names)
    await database.execute(text("UPDATE userdata.layer SET owner_id = :maker WHERE id = :layer"), names)
