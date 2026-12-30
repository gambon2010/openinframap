"""Fork: applying My layers' changes to the database and logging them (no HTTP)."""

import json
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.exceptions import HTTPException

from . import access
from .installation import installation_id
from .users import ANYONE, User

LAYER_OPS = {"layer_create", "layer_update", "layer_delete"}
FEATURE_OPS = {"feature_create", "feature_update", "feature_delete"}


def parse_time(value: Any) -> datetime:
    """When a change was made, as the browser says (ISO 8601); now if it can't be read."""
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return datetime.now(timezone.utc)
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def parse_uuid(value: Any, what: str) -> uuid.UUID:
    try:
        return uuid.UUID(str(value))
    except ValueError:
        raise HTTPException(400, f"Invalid {what}")


# Saves take turns, so the log's numbers come out in the order the saves finish: a page
# asking for "everything after the last I have" misses none.
SAVE_LOCK = 7_301_958


async def one_at_a_time(db: AsyncConnection) -> None:
    """Wait for a save under way; the next waits for this one to be committed."""
    await db.execute(text("SELECT pg_advisory_xact_lock(:lock)"), {"lock": SAVE_LOCK})


async def new_save(db: AsyncConnection, user: User, note: str | None = None) -> int:
    """What changes saved together are logged under: whose, and when."""
    return (
        await db.execute(
            text(
                """INSERT INTO userdata.save (author, note, user_id) VALUES (:author, :note, :user)
                   RETURNING id"""
            ),
            {
                "author": user.name or None,
                "note": note,
                "user": int(user.id) if user.id is not None else None,
            },
        )
    ).scalar_one()


async def layer_json(db: AsyncConnection, layer_id: uuid.UUID) -> dict | None:
    row = (
        await db.execute(
            text("SELECT id, name, style FROM userdata.layer WHERE id = :id AND NOT deleted"),
            {"id": layer_id},
        )
    ).first()
    if not row:
        return None
    return {"id": str(row.id), "name": row.name, "style": row.style}


async def feature_json(db: AsyncConnection, feature_id: uuid.UUID) -> dict | None:
    row = (
        await db.execute(
            text(
                """SELECT id, layer_id, ST_AsGeoJSON(geometry) AS geometry, properties
                     FROM userdata.feature WHERE id = :id AND NOT deleted"""
            ),
            {"id": feature_id},
        )
    ).first()
    if not row:
        return None
    return {
        "type": "Feature",
        "id": str(row.id),
        "layer_id": str(row.layer_id),
        "geometry": json.loads(row.geometry),
        "properties": row.properties,
    }


async def apply_change(db: AsyncConnection, save_id: int, change: dict, user: User = ANYONE) -> None:
    """Apply one change and log it with its state before and after (for the history
    and its playback), if the user may (access.py)."""
    op = change.get("op")
    if op not in LAYER_OPS | FEATURE_OPS:
        raise HTTPException(400, f"Unknown change: {op}")
    layer_id = parse_uuid(change.get("layer_id"), "layer id")
    data = change.get("data") or {}
    feature_id = None
    if op in LAYER_OPS:
        before = await layer_json(db, layer_id)
        await check_layer_access(db, user, op, layer_id, before, data)
        await change_layer(db, op, layer_id, data, user, before)
        after = await layer_json(db, layer_id)
    else:
        feature_id = parse_uuid(change.get("feature_id"), "feature id")
        before = await feature_json(db, feature_id)
        await check_feature_access(db, user, layer_id, before)
        await change_feature(db, op, feature_id, layer_id, data, user, before)
        after = await feature_json(db, feature_id)
    await log_change(db, save_id, op, layer_id, feature_id, before, after, change.get("made_at"))


async def check_layer_access(
    db: AsyncConnection, user: User, op: str, layer_id: uuid.UUID, before: dict | None, data: dict
) -> None:
    """A new layer is theirs; changing a layer's name or colour needs modify access;
    its lock, deleting it or making it again, the owner."""
    if op != "layer_update":
        await access.require(db, user, layer_id, "owner")
        return
    style = (before or {}).get("style", {})
    new_style = (data.get("style") or {}) if "style" in data else style
    if bool(new_style.get("locked")) != bool(style.get("locked")):
        await access.require(db, user, layer_id, "owner")
    only_locks = data.keys() <= {"style"} and without_lock(new_style) == without_lock(style)
    if not only_locks:
        await access.require(db, user, layer_id, "modify")


def without_lock(style: dict) -> dict:
    return {key: value for key, value in style.items() if key != "locked"}


async def check_feature_access(
    db: AsyncConnection, user: User, layer_id: uuid.UUID, before: dict | None
) -> None:
    """Changing a layer's items needs modify access; moving one to another layer,
    modify on both."""
    await access.require(db, user, layer_id, "modify")
    if before and before["layer_id"] != str(layer_id):
        await access.require(db, user, uuid.UUID(before["layer_id"]), "modify")


async def change_layer(
    db: AsyncConnection, op: str, layer_id: uuid.UUID, data: dict, user: User, before: dict | None
) -> None:
    """Make a layer (or make it again), rename or restyle it, or delete it."""
    if op == "layer_create":
        await db.execute(
            text(
                """INSERT INTO userdata.layer (id, name, style, owner_id, updated_by)
                   VALUES (:id, :name, :style, :owner, :by)
                   ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, style = EXCLUDED.style,
                       deleted = false, updated_at = now(), version = layer.version + 1,
                       updated_by = EXCLUDED.updated_by"""
            ),
            {
                "id": layer_id,
                "name": str(data.get("name") or "Layer"),
                "style": json.dumps(data.get("style") or {}),
                "owner": int(user.id) if user.id is not None else None,
                "by": user.name,
            },
        )
    elif op == "layer_update":
        if before is None:
            raise HTTPException(409, "That layer doesn't exist (any more)")
        await db.execute(
            text(
                """UPDATE userdata.layer SET name = :name, style = :style, updated_at = now(),
                          version = version + 1, updated_by = :by
                    WHERE id = :id"""
            ),
            {
                "by": user.name,
                "id": layer_id,
                "name": str(data.get("name", before["name"])),
                "style": json.dumps(data.get("style", before["style"])),
            },
        )
    else:
        await db.execute(
            text(
                """UPDATE userdata.layer SET deleted = true, updated_at = now(),
                          version = version + 1, updated_by = :by WHERE id = :id"""
            ),
            {"id": layer_id, "by": user.name},
        )


async def change_feature(
    db: AsyncConnection,
    op: str,
    feature_id: uuid.UUID,
    layer_id: uuid.UUID,
    data: dict,
    user: User,
    before: dict | None,
) -> None:
    """Save an item (new, changed, or moved to another layer), or delete it."""
    if op == "feature_delete":
        await db.execute(
            text(
                """UPDATE userdata.feature SET deleted = true, updated_at = now(),
                          version = version + 1, updated_by = :by WHERE id = :id"""
            ),
            {"id": feature_id, "by": user.name},
        )
        return
    geometry = data.get("geometry") or (before or {}).get("geometry")
    if not geometry:
        raise HTTPException(400, "A feature needs a geometry")
    properties = data.get("properties", (before or {}).get("properties", {}))
    await db.execute(
        text(
            """INSERT INTO userdata.feature (id, layer_id, geometry, properties, updated_by)
               VALUES (:id, :layer_id, ST_SetSRID(ST_GeomFromGeoJSON(:geometry), 4326), :properties,
                       :by)
               ON CONFLICT (id) DO UPDATE SET layer_id = EXCLUDED.layer_id,
                   geometry = EXCLUDED.geometry, properties = EXCLUDED.properties,
                   deleted = false, updated_at = now(), version = feature.version + 1,
                   updated_by = EXCLUDED.updated_by"""
        ),
        {
            "id": feature_id,
            "layer_id": layer_id,
            "geometry": json.dumps(geometry),
            "properties": json.dumps(properties),
            "by": user.name,
        },
    )


async def log_change(
    db: AsyncConnection,
    save_id: int,
    op: str,
    layer_id: uuid.UUID,
    feature_id: uuid.UUID | None,
    before: dict | None,
    after: dict | None,
    made_at: Any,
) -> None:
    """The change in the change log: what it was before and after, and when it was
    made (in the browser), for the history and its playback; and that it was made on this
    installation, where its number is its place in the log. Its stamp: after every change
    known here, even one from a computer whose clock is ahead (exchange/made.py)."""
    await db.execute(
        text(
            """WITH next AS (SELECT nextval('userdata.change_id_seq') AS id)
               INSERT INTO userdata.change (id, save_id, op, layer_id, feature_id, before, after,
                                            made_at, origin, origin_number, stamp)
               SELECT id, :save_id, :op, :layer_id, :feature_id, :before, :after, :made_at,
                      :origin, id,
                      greatest(floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint,
                               (SELECT max(stamp) + 1 FROM userdata.change))
                 FROM next"""
        ),
        {
            "save_id": save_id,
            "op": op,
            "layer_id": layer_id,
            "feature_id": feature_id,
            "before": json.dumps(before) if before is not None else None,
            "after": json.dumps(after) if after is not None else None,
            "made_at": parse_time(made_at),
            "origin": installation_id(),
        },
    )


# What's deleted, or in a deleted layer, doesn't exist for a browser (version 0): it can
# be made again.
VERSIONS = {
    "layer": """SELECT id, CASE WHEN deleted THEN 0 ELSE version END AS version
                  FROM userdata.layer WHERE id = ANY(:ids)""",
    "feature": """SELECT f.id, CASE WHEN f.deleted OR l.deleted THEN 0 ELSE f.version END AS version
                    FROM userdata.feature AS f JOIN userdata.layer AS l ON l.id = f.layer_id
                   WHERE f.id = ANY(:ids)""",
}


async def stale(db: AsyncConnection, bases: dict) -> list[str]:
    """The items whose version on the server isn't the one the browser's changes
    started from ({"layer:<id>": 3, "feature:<id>": 1}; 0: didn't exist): someone
    else saved them meanwhile. Saves take turns (one_at_a_time), so none changes until
    this one is done."""
    ids: dict[str, list[uuid.UUID]] = {"layer": [], "feature": []}
    for key in bases:
        kind, _, raw = str(key).partition(":")
        if kind not in ids:
            raise HTTPException(400, f"Invalid version key: {key}")
        ids[kind].append(parse_uuid(raw, f"{kind} id"))
    now: dict[str, int] = {}
    for kind, versions in VERSIONS.items():
        if ids[kind]:
            rows = await db.execute(text(versions), {"ids": ids[kind]})
            now.update({f"{kind}:{r.id}": r.version for r in rows})
    return [key for key, version in bases.items() if now.get(str(key), 0) != version]
