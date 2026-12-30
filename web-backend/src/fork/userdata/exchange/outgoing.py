"""Fork: what this computer has to tell a linked one: the changes it doesn't have yet to
the layers shared with it, their pictures, and what this one has (so the answer holds only
what's new)."""

import base64
import json
import time
import uuid
from collections.abc import Iterable
from dataclasses import replace
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .. import access
from ..installation import identity
from .links import LayerLink, Link, layer_links
from .log import held, layer_changes, not_held
from .made import Made, layer_story, limited_to, made_json

# By the network, a message stops once it's this long: the rest comes in the next.
MESSAGE_BYTES = 8_000_000


async def make_message(db: AsyncConnection, link: Link, is_file: bool) -> dict:
    """In a file: everything they don't say they have, to layers they haven't accepted yet
    too, as nothing says when the next one comes."""
    me = identity()
    links = await layer_links(db, link.id)
    shared = await shared_layers(db, links)
    sent_to = [each for each in shared if is_file or each.gets]
    changes = await changes_for(db, {each.layer_id: each.they_have for each in sent_to})
    told = await told_changes(db, changes, largest=None if is_file else MESSAGE_BYTES)
    return {
        "number": (await db.execute(text("SELECT nextval('userdata.message_number')"))).scalar_one(),
        "clock": time.time_ns() // 1_000_000,
        "name": me.name,
        "address": me.address,
        "layers": [{"id": each.layer_id, "name": each.name, "level": each.gives} for each in shared],
        # What it told us last: it answers at once if that has changed (network.py).
        "heard": {each.layer_id: each.gets for each in links if each.gets},
        "have": await held(db, [each.layer_id for each in shared]),
        "names": await installation_names(db, {change.origin for change in changes}),
        "more": len(told["changes"]) < len(changes),
        **told,
    }


async def shared_layers(db: AsyncConnection, of_computer: list[LayerLink]) -> list[LayerLink]:
    """The layers shared with it, or accepted from it, but those deleted here; by
    their name here, and with what it may really do."""
    links = {each.layer_id: each for each in of_computer if each.gives}
    rows = await db.execute(
        text("SELECT id, name, deleted FROM userdata.layer WHERE id = ANY(:ids)"),
        {"ids": [uuid.UUID(layer_id) for layer_id in links]},
    )
    here = {str(r.id): r for r in rows}
    received = await access.received_layers(db)
    return [
        as_passed_on(each, here.get(layer_id), received.get(layer_id))
        for layer_id, each in links.items()
        if layer_id not in here or not here[layer_id].deleted
    ]


def as_passed_on(link: LayerLink, here: Any, received: access.Received | None) -> LayerLink:
    # What can't be changed here can't be by those it's passed on to.
    passed_on_read_only = received is not None and received.read_only and not link.received
    gives = "view" if passed_on_read_only else link.gives
    return replace(link, gives=gives, name=here.name if here else link.name)


async def changes_for(db: AsyncConnection, theirs: dict[str, dict[str, int]]) -> list[Made]:
    """The changes to these layers they don't have, as they're to be told them, in order."""
    missing = await not_held(db, theirs)
    told = [each for change in missing if change.feature_id and (each := limited_to(change, theirs))]
    new = {change.id for change in missing}
    for layer_id in {change.layer_id for change in missing if change.layer_id}:
        story = layer_story(await layer_changes(db, layer_id))
        told += [change for change in story if change.id in new]
    return sorted(told, key=lambda change: change.key)


async def told_changes(db: AsyncConnection, changes: list[Made], largest: int | None) -> dict:
    """The changes, each with the picture it puts on the map, up to a size."""
    told: list[dict] = []
    pictures: list[dict] = []
    size = 0
    for change in changes:
        if largest and size > largest:
            break
        told.append(made_json(change))
        picture = await new_picture(db, change)
        pictures += picture
        size += len(json.dumps(told[-1])) + sum(len(each["data"]) for each in picture)
    return {"changes": told, "images": pictures}


async def new_picture(db: AsyncConnection, change: Made) -> list[dict]:
    """The picture a change puts on the map (one that was there already was sent then)."""
    shown, before = picture_of(change.after), picture_of(change.before)
    if not shown or shown == before:
        return []
    row = (
        await db.execute(
            text("SELECT name, mime, data FROM userdata.image WHERE CAST(id AS text) = :id"), {"id": shown}
        )
    ).first()
    if row is None:
        return []
    return [{"id": shown, "name": row.name, "mime": row.mime, "data": base64.b64encode(row.data).decode()}]


def picture_of(state: dict | None) -> str | None:
    image = (state or {}).get("properties", {}).get("image")
    return image if isinstance(image, str) else None


async def installation_names(db: AsyncConnection, installations: Iterable[str]) -> dict[str, str]:
    rows = await db.execute(
        text("SELECT id, name FROM userdata.installation WHERE id = ANY(:ids)"),
        {"ids": [uuid.UUID(each) for each in installations]},
    )
    return {str(r.id): r.name for r in rows}
