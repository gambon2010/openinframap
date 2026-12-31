"""Fork: My layers: all the layers, saving changes, and the history."""

import uuid
from typing import Any

from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse, Response

from ... import Request, get_db
from . import access
from .bell import bell
from .changes import apply_change, new_save, one_at_a_time, stale
from .news import features_json, last_change, layers_json, news_since, since_of, visible_layers
from .schema import ensure_schema
from .users import User, current_user


# PostgreSQL's errors about what it's given: a wrong value, a rule broken, and PostGIS's for a
# shape it can't read.
DATA_ERRORS = ("22", "23", "XX000")


async def read_json(request: Request) -> dict:
    try:
        body = await request.json()
    except ValueError:
        raise HTTPException(400, "Expected JSON")
    if not isinstance(body, dict):
        raise HTTPException(400, "Expected a JSON object")
    return body


async def everything(request: Request) -> Response:
    """The layers the user can see, with their features (GeoJSON, EPSG:4326), their
    access ("view", "modify", "owner") and owner; the last change they include, to ask
    for what comes after it (news.py)."""
    db = get_db(request)
    await ensure_schema(db)
    # Before the layers: a change saved meanwhile is asked for again, never missed.
    last = await last_change(db)
    seen = await visible_layers(db, current_user(request))
    layers = await layers_json(db, seen, list(seen))
    by_layer: dict[str, list[dict]] = {layer["id"]: [] for layer in layers}
    for feature in await features_json(db, layer_ids=list(by_layer)):
        by_layer[feature.pop("layer_id")].append(feature)
    return JSONResponse(
        {
            "last_change": last,
            "layers": [{**layer, "features": by_layer[layer["id"]]} for layer in layers],
        }
    )


async def save(request: Request) -> Response:
    """Apply the browser's unsaved changes, in order, all or nothing: {changes,
    bases: {"layer:<id>" | "feature:<id>": the version they started from}, since: the
    last change it has}. Gives what's new since then, these changes included (news.py).
    409 with the items saved by someone else meanwhile; a change that can't be applied
    is refused with its place in the list."""
    db = get_db(request)
    await ensure_schema(db)
    body = await read_json(request)
    changes = body.get("changes") or []
    if not isinstance(changes, list) or not changes:
        raise HTTPException(400, "No changes")
    user = current_user(request)
    # Someone else saved some of these meanwhile: nothing is saved, the browser
    # fetches them, merges (state/merge.ts) and saves again.
    bases = body.get("bases") or {}
    if not isinstance(bases, dict):
        raise HTTPException(400, "bases must be an object")
    await one_at_a_time(db)
    conflicts = await stale(db, bases)
    if conflicts:
        await db.rollback()
        return JSONResponse({"error": "Changed by someone else meanwhile", "conflicts": conflicts}, 409)
    try:
        await apply_all(db, user, changes, body.get("note"))
    except ChangeRefused as refused:
        await db.rollback()
        return JSONResponse({"error": refused.detail, "change": refused.place}, refused.status_code)
    await db.commit()
    bell.ring()
    return JSONResponse(await news_since(db, user, since_of(body.get("since"))))


class ChangeRefused(HTTPException):
    """One of several changes couldn't be made: its place among them."""

    def __init__(self, refused: HTTPException, place: int) -> None:
        super().__init__(refused.status_code, refused.detail)
        self.place = place


async def apply_all(db: AsyncConnection, user: User, changes: list[dict], note: str | None) -> None:
    """Changes made together, in order, logged as one save (not committed)."""
    save_id = await new_save(db, user, note)
    for place, change in enumerate(changes):
        try:
            await apply_change(db, save_id, change, user)
        except HTTPException as refused:
            raise ChangeRefused(refused, place) from refused
        except DBAPIError as error:
            if not is_about_the_data(error):
                raise
            raise ChangeRefused(HTTPException(400, "That change can't be saved"), place) from error


def is_about_the_data(error: DBAPIError) -> bool:
    """Whether trying again would fail for ever (a broken shape, a layer never made), rather than
    the database being away for a moment."""
    return str(getattr(error.orig, "sqlstate", None) or "").startswith(DATA_ERRORS)


async def history(request: Request) -> Response:
    """?since=<the last change the page has> (default: all): every change saved since to a
    layer the user can see (deleted ones too, as they could), oldest first, for playing the
    layers' history back; and their access to each of those layers."""
    db = get_db(request)
    await ensure_schema(db)
    levels = await access.levels(db, current_user(request), deleted=True)
    seen = {layer: level for layer, level in levels.items() if access.at_least(level, "view")}
    rows = await db.execute(
        text(
            """SELECT c.id, s.saved_at, c.op, c.layer_id, c.feature_id, c.made_at,
                      CASE WHEN c.received THEN c.outcome ELSE c.after END AS after,
                      s.author || coalesce(' (' || i.name || ')', '') AS author
                 FROM userdata.change c JOIN userdata.save s ON s.id = c.save_id
                 LEFT JOIN userdata.installation i ON i.id = s.origin
                WHERE c.id > :since AND c.layer_id = ANY(:seen)
                ORDER BY c.id"""
        ),
        {
            "since": since_of(request.query_params.get("since")),
            "seen": [uuid.UUID(layer) for layer in seen],
        },
    )
    return JSONResponse({"changes": [saved_change_json(r) for r in rows], "access": seen})


def saved_change_json(r: Any) -> dict:
    return {
        "id": r.id,
        "saved_at": r.saved_at.isoformat(),
        "author": r.author,
        "op": r.op,
        "layer_id": str(r.layer_id),
        "feature_id": str(r.feature_id) if r.feature_id else None,
        "after": r.after,
        "made_at": r.made_at.isoformat(),
    }
