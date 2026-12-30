"""
Fork: the fields two computers changed without knowing of each other
(userdata.to_check): the later change stayed, and both values are kept until someone here
says which is right, or changes the field again. Each computer keeps its own.

    GET  /userdata/to-check         {items: [...], offers}: in the layers you may change; and
                                    how many layers wait to be accepted
    POST /userdata/to-check/{id}    {put_back: bool}: the other value put back, or fine as it is
"""

import json
import uuid
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from .... import Request, get_db
from .. import access
from ..bell import bell
from ..changes import apply_change, feature_json, layer_json, new_save, one_at_a_time
from ..installation import installation_id
from ..layers import read_json
from ..merge import ABSENT, DELETED, fields_of, from_fields, same
from ..schema import ensure_schema
from ..users import User, current_user
from .fold import Lost
from .here import ItemHere, LayerHere
from .links import count_offers
from .made import Made


async def keep_to_check(db: AsyncConnection, here: ItemHere | LayerHere, lost: dict[str, Lost]) -> int:
    """Keeps these for someone to check; how many."""
    if here.now is None:
        return 0
    is_item = isinstance(here, ItemHere)
    layer_id = uuid.UUID(here.now["layer_id"] if is_item else here.id)
    feature_id = uuid.UUID(here.id) if is_item else None
    now = fields_of(here.now)
    for field, value in lost.items():
        thing = {"layer": layer_id, "feature": feature_id, "field": field}
        await db.execute(
            text(
                """DELETE FROM userdata.to_check
                    WHERE layer_id = :layer AND field = :field AND feature_id IS NOT DISTINCT FROM :feature"""
            ),
            thing,
        )
        await db.execute(
            text(
                """INSERT INTO userdata.to_check (layer_id, feature_id, field, kept, other, kept_by, other_by)
                   VALUES (:layer, :feature, :field, :kept, :other, :kept_by, :other_by)"""
            ),
            {
                **thing,
                "kept": json.dumps(boxed(now.get(field, ABSENT))),
                "other": json.dumps(boxed(ABSENT if field == DELETED else value.value)),
                "kept_by": await name_of(db, value.kept),
                "other_by": await name_of(db, value.lost),
            },
        )
    return len(lost)


def boxed(value: Any) -> dict:
    """A field's value; {}: it isn't there."""
    return {} if value is ABSENT else {"value": value}


async def name_of(db: AsyncConnection, change: Made) -> str | None:
    """Who made a change, and on which computer if not this one."""
    if change.origin == str(installation_id()):
        return change.author
    row = await db.execute(
        text("SELECT name FROM userdata.installation WHERE id = :id"), {"id": uuid.UUID(change.origin)}
    )
    computer = row.scalar()
    return " ".join(part for part in (change.author, f"({computer})" if computer else "") if part) or None


async def state_of(db: AsyncConnection, mark: Any) -> dict | None:
    if mark.feature_id:
        return await feature_json(db, mark.feature_id)
    return await layer_json(db, mark.layer_id)


def still_stands(mark: Any, state: dict | None) -> bool:
    """Whether the field is still as it was left: changed since, someone has seen to it."""
    if state is None:
        return False
    return mark.field == DELETED or same(boxed(fields_of(state).get(mark.field, ABSENT)), mark.kept)


async def to_check(request: Request) -> Response:
    db = get_db(request)
    await ensure_schema(db)
    levels = await access.levels(db, current_user(request))
    received = await access.received_layers(db)
    rows = (await db.execute(text("SELECT * FROM userdata.to_check ORDER BY found_at, id"))).all()
    items = []
    for mark in rows:
        layer = str(mark.layer_id)
        read_only = layer in received and received[layer].read_only
        if read_only or not access.at_least(levels.get(layer, "none"), "modify"):
            continue
        state = await state_of(db, mark)
        if state and still_stands(mark, state):
            items.append(mark_json(mark, state))
    return JSONResponse({"items": items, "offers": await count_offers(db)})


def mark_json(mark: Any, state: dict) -> dict:
    return {
        "id": mark.id,
        "layer_id": str(state["layer_id"] if mark.feature_id else mark.layer_id),
        "feature_id": str(mark.feature_id) if mark.feature_id else None,
        "field": mark.field,
        "kept": mark.kept.get("value"),
        "other": mark.other.get("value"),
        "kept_by": mark.kept_by,
        "other_by": mark.other_by,
    }


async def settle(request: Request) -> Response:
    db = get_db(request)
    await ensure_schema(db)
    put_back = bool((await read_json(request)).get("put_back"))
    user = current_user(request)
    await one_at_a_time(db)
    mark = (
        await db.execute(
            text("SELECT * FROM userdata.to_check WHERE id = :id"), {"id": request.path_params["mark_id"]}
        )
    ).first()
    state = await state_of(db, mark) if mark else None
    if mark is None or state is None or not still_stands(mark, state):
        raise HTTPException(409, "It has changed since: nothing left to check there")
    layer_id = state["layer_id"] if mark.feature_id else str(mark.layer_id)
    await access.require(db, user, uuid.UUID(layer_id), "modify")
    if put_back:
        await put_other_back(db, user, mark, state, layer_id)
    await db.execute(text("DELETE FROM userdata.to_check WHERE id = :id"), {"id": mark.id})
    await db.commit()
    bell.ring()
    return JSONResponse({"ok": True})


async def put_other_back(db: AsyncConnection, user: User, mark: Any, state: dict, layer_id: str) -> None:
    """An ordinary change, by this user: in the history, and sent to the others."""
    kind = "feature" if mark.feature_id else "layer"
    change: dict[str, Any] = {"op": f"{kind}_update", "layer_id": layer_id}
    if mark.feature_id:
        change["feature_id"] = str(mark.feature_id)
    if mark.field == DELETED:
        change["op"] = f"{kind}_delete"
    else:
        fields = fields_of(state)
        fields.pop(mark.field, None)
        if "value" in mark.other:
            fields[mark.field] = mark.other["value"]
        data = from_fields(state["id"], fields)
        change |= {"data": data, "layer_id": data.get("layer_id", layer_id)}
    await apply_change(db, await new_save(db, user), change, user)


routes = [
    Route("/userdata/to-check", endpoint=to_check),
    Route("/userdata/to-check/{mark_id:int}", endpoint=settle, methods=["POST"]),
]
