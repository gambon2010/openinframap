"""Fork: what's new in My layers since a change of the log, for one user
(docs/plans/archive/live-sync.md): only the layers and items changed since, as they are
now, so a page isn't sent everything again at each edit.

    GET /userdata/changes?since=<the last change the page has>
"""

from __future__ import annotations

import json
import uuid
from dataclasses import asdict
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.responses import JSONResponse, Response

from ... import Request, get_db
from . import access
from .schema import ensure_schema
from .users import User, current_user


async def last_change(db: AsyncConnection) -> int:
    return (await db.execute(text("SELECT coalesce(max(id), 0) FROM userdata.change"))).scalar() or 0


async def visible_layers(db: AsyncConnection, user: User) -> dict[str, access.Level]:
    """The layers a user can see, with their access."""
    levels = await access.levels(db, user)
    return {layer: level for layer, level in levels.items() if access.at_least(level, "view")}


async def layers_json(db: AsyncConnection, seen: dict[str, access.Level], ids: list[str]) -> list[dict]:
    """These layers, without their items, for someone who sees `seen`."""
    received = await access.received_layers(db)
    rows = await db.execute(
        text(
            """SELECT l.id, l.name, l.style, l.version, l.updated_by, l.updated_at, u.name AS owner
                 FROM userdata.layer AS l LEFT JOIN userdata.app_user AS u ON u.id = l.owner_id
                WHERE NOT l.deleted AND l.id = ANY(:ids) ORDER BY l.created_at"""
        ),
        {"ids": [uuid.UUID(layer) for layer in ids if layer in seen]},
    )
    return [
        {
            "id": str(r.id),
            "name": r.name,
            "style": r.style,
            "access": seen[str(r.id)],
            "version": r.version,
            "updated_by": r.updated_by,
            "updated_at": r.updated_at.isoformat(),
            "owner": r.owner,
            # From another computer: which, and whether it can be changed here.
            "received": asdict(received[str(r.id)]) if str(r.id) in received else None,
        }
        for r in rows
    ]


async def features_json(
    db: AsyncConnection, layer_ids: list[str], ids: list[uuid.UUID] | None = None
) -> list[dict]:
    """The items of these layers (only those of `ids`, if given)."""
    rows = await db.execute(
        text(
            f"""SELECT f.id, f.layer_id, ST_AsGeoJSON(f.geometry) AS geometry, f.properties,
                       f.version, f.updated_by, f.updated_at
                  FROM userdata.feature AS f
                 WHERE NOT f.deleted AND f.layer_id = ANY(:layers)
                       {"" if ids is None else "AND f.id = ANY(:ids)"}
                 ORDER BY f.created_at"""
        ),
        {"layers": [uuid.UUID(layer) for layer in layer_ids]} | ({} if ids is None else {"ids": ids}),
    )
    return [
        {
            "type": "Feature",
            "id": str(r.id),
            "layer_id": str(r.layer_id),
            "geometry": json.loads(r.geometry),
            "properties": r.properties,
            # Its version (a change says it started from it), who saved it last and when.
            "version": r.version,
            "updated_by": r.updated_by,
            "updated_at": r.updated_at.isoformat(),
        }
        for r in rows
    ]


def since_of(value: Any) -> int:
    """The last change a page says it has; 0 (everything) if it can't be read."""
    try:
        return max(0, int(value))
    except (TypeError, ValueError):
        return 0


async def gone_json(db: AsyncConnection, ids: list[uuid.UUID]) -> list[dict]:
    """Items a page has to take away, and who changed them last (deleted, or put in a
    layer the user can't see)."""
    rows = await db.execute(
        text("SELECT id, updated_by FROM userdata.feature WHERE id = ANY(:ids) ORDER BY id"), {"ids": ids}
    )
    return [{"id": str(r.id), "by": r.updated_by} for r in rows]


async def news_since(db: AsyncConnection, user: User, since: int) -> dict:
    """The layers and items changed after `since` that the user can see, and those
    gone. `last` before `since`: the database was replaced by an older one, the
    page asks for everything again."""
    last = await last_change(db)
    rows = (
        await db.execute(
            text(
                """SELECT DISTINCT layer_id, feature_id, op = 'layer_create' AS made FROM userdata.change
                    WHERE id > :since AND id <= :last"""
            ),
            {"since": since, "last": last},
        )
    ).all()
    levels = await access.levels(db, user, deleted=True)
    known = {str(r.layer_id) for r in rows if access.at_least(levels.get(str(r.layer_id), "none"), "view")}
    items = {r.feature_id for r in rows if r.feature_id and str(r.layer_id) in known}
    seen = await visible_layers(db, user)
    layers = await layers_json(db, seen, list(known))
    features = await features_json(db, list(seen), list(items))
    # A layer made (again) comes with all its items: those it had aren't in the log anew.
    made = {str(r.layer_id) for r in rows if r.made}
    there = {feature["id"] for feature in features}
    of_made = await features_json(db, [layer["id"] for layer in layers if layer["id"] in made])
    features += [feature for feature in of_made if feature["id"] not in there]
    return {
        "last": last,
        "layers": layers,
        "features": features,
        "gone_layers": sorted(known - {layer["id"] for layer in layers}),
        "gone_features": await gone_json(db, [item for item in items if str(item) not in there]),
    }


async def changes(request: Request) -> Response:
    db = get_db(request)
    await ensure_schema(db)
    since = since_of(request.query_params.get("since"))
    return JSONResponse(await news_since(db, current_user(request), since))
