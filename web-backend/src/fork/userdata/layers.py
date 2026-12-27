"""Fork: My layers: all the layers, saving changes, and the history."""

from sqlalchemy import text
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse, Response

from ... import Request, get_db
from . import access
from .bell import bell
from .changes import apply_change, one_at_a_time, stale
from .news import features_json, last_change, layers_json, news_since, since_of, visible_layers
from .schema import ensure_schema
from .users import current_user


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
    save_id = (
        await db.execute(
            text(
                """INSERT INTO userdata.save (author, note, user_id) VALUES (:author, :note, :user)
                   RETURNING id"""
            ),
            {
                # The account's name when logged in.
                "author": user.name or None,
                "note": body.get("note"),
                "user": int(user.id) if user.id is not None else None,
            },
        )
    ).scalar_one()
    for place, change in enumerate(changes):
        try:
            await apply_change(db, save_id, change, user)
        except HTTPException as refused:
            await db.rollback()
            return JSONResponse({"error": refused.detail, "change": place}, refused.status_code)
    await db.commit()
    bell.ring()
    return JSONResponse(await news_since(db, user, since_of(body.get("since"))))


async def history(request: Request) -> Response:
    """Every saved change to a layer the user can see (deleted ones too, as they
    could), oldest first, for playing the layers' history back."""
    db = get_db(request)
    await ensure_schema(db)
    seen = {
        k
        for k, v in (await access.levels(db, current_user(request), deleted=True)).items()
        if access.at_least(v, "view")
    }
    rows = (
        await db.execute(
            text(
                """SELECT c.id, c.save_id, s.saved_at, s.author, s.note, c.op, c.layer_id,
                          c.feature_id, c.after, c.made_at
                     FROM userdata.change c JOIN userdata.save s ON s.id = c.save_id
                    ORDER BY c.id"""
            )
        )
    ).all()
    return JSONResponse(
        {
            "changes": [
                {
                    "id": r.id,
                    "save_id": r.save_id,
                    "saved_at": r.saved_at.isoformat(),
                    "author": r.author,
                    "note": r.note,
                    "op": r.op,
                    "layer_id": str(r.layer_id),
                    "feature_id": str(r.feature_id) if r.feature_id else None,
                    "after": r.after,
                    "made_at": r.made_at.isoformat(),
                }
                for r in rows
                if str(r.layer_id) in seen
            ]
        }
    )
