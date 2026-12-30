"""
Fork: live updates (docs/plans/archive/live-sync.md): each
open page keeps a connection here (Server-Sent Events) and is told when something
it can see was saved, so it fetches it (the browser merges it with its unsaved
changes). As soon as something is saved or shared (bell.py):

- "changes": new saved changes on layers the user can see: the log's last (what changed
  is asked for: news.py);
- "access": what the user can see changed (a layer shared with them, or not any more),
  the page loads everything again; not for a layer they've just made, which is in the
  changes;
- "people", "point": who else is there, and a place one of them points at (presence.py).

The event id is the last change seen: a page that reconnects (the browser does it by
itself, with Last-Event-ID) is told what it missed. The stream holds no database
connection (main.py's middleware skips it, STREAMING): it takes one for each check.

    GET /userdata/events
"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator, Iterator
from dataclasses import dataclass

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine
from starlette.responses import Response, StreamingResponse

from ... import Request
from . import access
from .bell import bell, wait_for
from .exchange.links import count_offers
from .news import last_change
from .presence import Point, people_json, presence
from .schema import ensure_schema
from .users import User, current_user

# Seconds without being told of anything before looking anyway (a database replaced
# meanwhile...); a comment sent then keeps the connection open through proxies.
LOOK_ANYWAY = 25.0
# Paths main.py's database middleware leaves alone (they'd hold a connection).
STREAMING = ("/userdata/events", "/peer/exchange")


def event(kind: str, data: dict, event_id: int | None = None) -> str:
    head = f"id: {event_id}\n" if event_id is not None else ""
    return f"{head}event: {kind}\ndata: {json.dumps(data)}\n\n"


@dataclass(frozen=True)
class Look:
    """How things are for a user."""

    # The log's last change of all.
    last: int
    # Whether the user can see any of those since the last look.
    changed: bool
    # The layers they can see, and how.
    seen: dict[str, access.Level]
    # Those received from other computers, by id.
    received: dict[str, access.Received]
    # How many layers other computers would like to share.
    offers: int
    # Their own layers made since the last look.
    made: set[str]
    people: list[dict]
    points: list[Point]


async def layers_changed(db: AsyncConnection, since: int, last: int) -> tuple[set[str], set[str]]:
    """The layers changed after `since` and up to `last`, and those of them made then."""
    if last <= since:
        return set(), set()
    rows = await db.execute(
        text(
            """SELECT layer_id, bool_or(op = 'layer_create') AS made FROM userdata.change
                WHERE id > :since AND id <= :last GROUP BY layer_id"""
        ),
        {"since": since, "last": last},
    )
    made_by_layer = {str(r.layer_id): r.made for r in rows}
    return set(made_by_layer), {layer for layer, made in made_by_layer.items() if made}


async def look(engine: AsyncEngine, user: User, since: int, last_point: int = 0) -> Look:
    """What's new since change `since` (and the point `last_point`)."""
    others = presence.others(user)
    points = presence.points_after(user, last_point)
    async with engine.connect() as db:
        await ensure_schema(db)
        last = await last_change(db)
        levels = await access.levels(db, user, deleted=True)
        seen = {layer: level for layer, level in levels.items() if access.at_least(level, "view")}
        received = await access.received_layers(db)
        offers = await count_offers(db)
        changed, made = await layers_changed(db, since, last)
        told_of = {here.user_id for here in others} | {point.user_id for point in points}
        theirs = await access.seen_by(db, told_of)
    return Look(
        last=last,
        changed=not changed.isdisjoint(seen),
        seen=seen,
        received={layer: of for layer, of in received.items() if layer in seen},
        offers=offers,
        # Not someone else's: it may have been shared after the page had heard of its making.
        made={layer for layer in made if seen.get(layer) == "owner"},
        people=people_json(others, set(seen), theirs),
        points=[point for point in points if not theirs.get(point.user_id, set()).isdisjoint(seen)],
    )


def sees_differently(before: Look, now: Look) -> bool:
    """Whether what they can see changed, other than by layers they've just made."""
    just_made = now.made - before.seen.keys()
    others = {layer: level for layer, level in now.seen.items() if layer not in just_made}
    shared_by_others = (now.received, now.offers) != (before.received, before.offers)
    return others != before.seen or shared_by_others


def told(before: Look, now: Look) -> Iterator[str]:
    """What to tell a page, from one look to the next."""
    if now.changed:
        yield event("changes", {"last": now.last}, now.last)
    if sees_differently(before, now):
        yield event("access", {}, now.last)
    if now.people != before.people:
        yield event("people", {"people": now.people})
    for point in now.points:
        yield event("point", {"id": point.user_id, "name": point.name, "lon": point.lon, "lat": point.lat})


async def stream(engine: AsyncEngine, user: User, since: int | None) -> AsyncIterator[str]:
    rung = bell.listen()
    last_point = presence.last_point
    try:
        # A reconnection: what was missed since the last event it had.
        now = await look(engine, user, 0 if since is None else since, last_point)
        if since is not None and now.changed:
            yield event("changes", {"last": now.last}, now.last)
        yield event("ready", {"last": now.last}, now.last)
        yield event("people", {"people": now.people})
        while True:
            is_rung = await wait_for(rung, LOOK_ANYWAY)
            before, seen_point = now, last_point
            last_point = presence.last_point
            now = await look(engine, user, before.last, seen_point)
            for each in told(before, now):
                yield each
            if not is_rung:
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
