"""Fork: the AI programs' tools `my_layers` and `change_layers`: the user's own layers, seen
and changed through the rules and the history everyone's changes go through
(../userdata/access.py, changes.py)."""

import uuid
from typing import Annotated, Any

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
NOTE_IN_HISTORY = "By an AI program"

Point = tuple[Annotated[float, Field(ge=-90, le=90)], Annotated[float, Field(ge=-180, le=180)]]


class Looks(BaseModel):
    """What an item says and how it looks: what's left out stays as it is."""

    name: str | None = None
    note: str | None = None
    color: Annotated[str | None, Field(pattern="^#[0-9a-fA-F]{6}$")] = None


class NewItem(Looks):
    """One of: point (a marker, or a military symbol), line, area. Points are [lat, lon]."""

    point: Point | None = None
    line: Annotated[list[Point] | None, Field(min_length=2)] = None
    area: Annotated[list[Point] | None, Field(min_length=3)] = None
    symbol: Annotated[
        str | None, Field(pattern=r"^[A-Z*-]{10,15}$", description="MIL-STD-2525C code, for a point")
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
        await share_with_maker(database, layer_id, program.made_by)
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
        raise Refused("The map's user hasn't allowed this program to delete items. Nothing was changed.")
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
    if sum(shape is not None for shape in (item.point, item.line, item.area)) != 1:
        raise Refused("Each new item needs one of point, line or area. Nothing was changed.")
    if item.symbol and not item.point:
        raise Refused("A military symbol goes on a point. Nothing was changed.")
    if item.point:
        geometry: dict[str, Any] = {"type": "Point", "coordinates": lon_lat(item.point)}
        kind = {"kind": "symbol", "sidc": item.symbol} if item.symbol else {"kind": "marker"}
    elif item.line:
        geometry = {"type": "LineString", "coordinates": [lon_lat(point) for point in item.line]}
        kind = {"kind": "drawing"}
    else:
        corners = [lon_lat(point) for point in item.area or []]
        closed = corners if corners[0] == corners[-1] else [*corners, corners[0]]
        geometry = {"type": "Polygon", "coordinates": [closed]}
        kind = {"kind": "drawing"}
    return {"geometry": geometry, "properties": {**kind, **said_of(item)}}


def changed(item: dict, wanted: ItemChange) -> dict:
    geometry = item["geometry"]
    if wanted.point:
        if geometry["type"] != "Point":
            raise Refused(f"Item {wanted.id} isn't a point: it can't be moved here. Nothing was changed.")
        geometry = {"type": "Point", "coordinates": lon_lat(wanted.point)}
    return {"geometry": geometry, "properties": {**item["properties"], **said_of(wanted)}}


def lon_lat(point: Point) -> list[float]:
    return [point[1], point[0]]


async def share_with_maker(database: AsyncConnection, layer_id: str, made_by: int) -> None:
    """A layer a program makes is its own: whoever added the program can change it too."""
    await database.execute(
        text("INSERT INTO userdata.layer_access (layer_id, user_id, level) VALUES (:layer, :user, 'modify')"),
        {"layer": uuid.UUID(layer_id), "user": made_by},
    )
