"""Fork: the changes in the database (userdata.change) as they go from computer to
computer (made.py), and the last one held from each."""

import json
import uuid
from collections.abc import Collection
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .made import Made

# {layer: {installation: the number of its last change held}}
Held = dict[str, dict[str, int]]

# The layers a change touches: its own, or its item's before and after.
TOUCHED = """SELECT c.id, c.layer_id AS layer FROM userdata.change AS c
              WHERE c.feature_id IS NULL AND c.layer_id = ANY(CAST(CAST(:layers AS text[]) AS uuid[]))
             UNION SELECT c.id, CAST(c.before->>'layer_id' AS uuid) FROM userdata.change AS c
              WHERE c.feature_id IS NOT NULL AND c.before->>'layer_id' = ANY(CAST(:layers AS text[]))
             UNION SELECT c.id, CAST(c.after->>'layer_id' AS uuid) FROM userdata.change AS c
              WHERE c.feature_id IS NOT NULL AND c.after->>'layer_id' = ANY(CAST(:layers AS text[]))"""
COLUMNS = """c.origin, c.origin_number, c.stamp, c.layer_id, c.feature_id, c.before, c.after,
             c.made_at, s.author"""
IN_ORDER = "ORDER BY c.stamp, c.origin, c.origin_number"


def made_from(row: Any) -> Made:
    return Made(
        origin=str(row.origin),
        number=row.origin_number,
        stamp=row.stamp,
        layer_id=None if row.feature_id else str(row.layer_id),
        feature_id=str(row.feature_id) if row.feature_id else None,
        before=row.before,
        after=row.after,
        made_at=row.made_at.isoformat(),
        author=row.author,
    )


async def held(db: AsyncConnection, layers: Collection[str]) -> Held:
    """The last change held of each of these layers, from each computer."""
    rows = await db.execute(
        text(
            f"""SELECT t.layer, c.origin, max(c.origin_number) AS last
                  FROM ({TOUCHED}) AS t JOIN userdata.change AS c ON c.id = t.id
                 GROUP BY t.layer, c.origin"""
        ),
        {"layers": list(layers)},
    )
    found: Held = {layer: {} for layer in layers}
    for r in rows:
        found[str(r.layer)][str(r.origin)] = r.last
    return found


async def not_held(db: AsyncConnection, theirs: Held) -> list[Made]:
    """The changes to these layers that someone who holds that doesn't have, in order."""
    rows = await db.execute(
        text(
            f"""SELECT {COLUMNS} FROM userdata.change AS c JOIN userdata.save AS s ON s.id = c.save_id
                 WHERE c.id IN (
                     SELECT t.id FROM ({TOUCHED}) AS t JOIN userdata.change AS c ON c.id = t.id
                      WHERE c.origin_number > coalesce(
                          CAST(CAST(:theirs AS jsonb) -> CAST(t.layer AS text)
                               ->> CAST(c.origin AS text) AS bigint), 0))
                 {IN_ORDER}"""
        ),
        {"layers": list(theirs), "theirs": json.dumps(theirs)},
    )
    return [made_from(r) for r in rows]


async def layer_changes(db: AsyncConnection, layer_id: str) -> list[Made]:
    """Every change to a layer itself (not its items), in order."""
    rows = await db.execute(
        text(
            f"""SELECT {COLUMNS} FROM userdata.change AS c JOIN userdata.save AS s ON s.id = c.save_id
                 WHERE c.layer_id = :id AND c.feature_id IS NULL {IN_ORDER}"""
        ),
        {"id": uuid.UUID(layer_id)},
    )
    return [made_from(r) for r in rows]


async def item_changes(db: AsyncConnection, feature_id: str) -> list[Made]:
    """Every change to an item, in order."""
    rows = await db.execute(
        text(
            f"""SELECT {COLUMNS} FROM userdata.change AS c JOIN userdata.save AS s ON s.id = c.save_id
                 WHERE c.feature_id = :id {IN_ORDER}"""
        ),
        {"id": uuid.UUID(feature_id)},
    )
    return [made_from(r) for r in rows]
