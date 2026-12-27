"""
Fork: live updates (docs/plans/archive/live-sync.md): each
open page keeps a connection here (Server-Sent Events) and is told when something
it can see was saved, so it fetches it (the browser merges it with its unsaved
changes). As soon as something is saved or shared (bell.py):

- "changes": new saved changes on layers the user can see: the log's last (what changed
  is asked for: news.py);
- "access": what the user can see changed (a layer shared with them, or not any more).

The event id is the last change seen: a page that reconnects (the browser does it by
itself, with Last-Event-ID) is told what it missed. The stream holds no database
connection (main.py's middleware skips it, STREAMING): it takes one for each check.

    GET /userdata/events
"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine
from starlette.responses import Response, StreamingResponse

from ... import Request
from . import access
from .bell import bell, wait_for
from .news import last_change
from .schema import ensure_schema
from .users import User, current_user

# Seconds without being told of anything before looking anyway (a database replaced
# meanwhile...); a comment sent then keeps the connection open through proxies.
LOOK_ANYWAY = 25.0
# Paths main.py's database middleware leaves alone (they'd hold a connection).
STREAMING = ("/userdata/events",)


def event(kind: str, data: dict, event_id: int | None = None) -> str:
    head = f"id: {event_id}\n" if event_id is not None else ""
    return f"{head}event: {kind}\ndata: {json.dumps(data)}\n\n"


async def look(engine: AsyncEngine, user: User, since: int) -> tuple[int, bool, str]:
    """What's new since change `since`: the last change of all, whether the user can see
    any of the new ones, what they can see (as a fingerprint)."""
    async with engine.connect() as db:
        await ensure_schema(db)
        last = await last_change(db)
        levels = await access.levels(db, user, deleted=True)
        seen = {layer: level for layer, level in levels.items() if access.at_least(level, "view")}
        changed: set[str] = set()
        if last > since:
            rows = await db.execute(
                text("SELECT DISTINCT layer_id FROM userdata.change WHERE id > :since AND id <= :last"),
                {"since": since, "last": last},
            )
            changed = {str(r.layer_id) for r in rows}
    fingerprint = ",".join(sorted(f"{layer}={level}" for layer, level in seen.items()))
    return last, not changed.isdisjoint(seen), fingerprint


async def stream(engine: AsyncEngine, user: User, since: int | None) -> AsyncIterator[str]:
    rung = bell.listen()
    try:
        last, _, seen = await look(engine, user, 0)
        # A reconnection: what was missed since the last event it had.
        if since is not None and since < last:
            last, changed, seen = await look(engine, user, since)
            if changed:
                yield event("changes", {"last": last}, last)
        yield event("ready", {"last": last}, last)
        while True:
            told = await wait_for(rung, LOOK_ANYWAY)
            new_last, changed, new_seen = await look(engine, user, last)
            if changed:
                yield event("changes", {"last": new_last}, new_last)
            if new_seen != seen:
                yield event("access", {}, new_last)
            last, seen = new_last, new_seen
            if not told:
                yield ": still here\n\n"
    finally:
        bell.leave(rung)


async def events(request: Request) -> Response:
    engine: AsyncEngine = request.scope["state"]["db_engine"]
    try:
        since: int | None = int(request.headers.get("last-event-id", ""))
    except ValueError:
        since = None
    return StreamingResponse(
        stream(engine, current_user(request), since),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
