"""
Fork: who has My layers open, what they've selected, and the places they point at
(docs/plans/archive/live-sync.md). In memory only, never logged: a sign for the others,
nothing is locked. Told through the open pages' connections (events.py), to those who
share a layer with them; never what's selected in a layer someone can't see.

    POST /userdata/presence  {page, selected: [{layer, item}]}: here, with this selected;
                             said again now and then. {page, selected: null}: gone
    POST /userdata/point     {lon, lat}: "look here"
"""

from __future__ import annotations

import time
from collections import deque
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any

from starlette.exceptions import HTTPException
from starlette.responses import Response
from starlette.routing import Route

from ... import Request
from .bell import bell
from .layers import read_json
from .users import User, current_user

# A page says it's here every 20 s (state/presence.ts), a tab in the background once a
# minute at most (browsers slow its timers down): gone after this long without a word.
GONE_AFTER = 90.0
MAX_SELECTED = 200
MAX_ID_LENGTH = 64
POINTS_KEPT = 50


@dataclass(frozen=True)
class Selected:
    layer: str
    item: str


@dataclass(frozen=True)
class Here:
    """Someone's page."""

    user_id: str
    name: str
    selected: tuple[Selected, ...]
    until: float


@dataclass(frozen=True)
class Point:
    number: int
    user_id: str
    name: str
    lon: float
    lat: float


class Presence:
    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        # By account and page: nobody can speak for another.
        self._pages: dict[tuple[str, str], Here] = {}
        self._points: deque[Point] = deque(maxlen=POINTS_KEPT)
        self.last_point = 0

    def say(self, user: User, page: str, selected: tuple[Selected, ...]) -> bool:
        """A page is here; whether that's news."""
        if user.id is None:
            return False
        before = self._pages.get((user.id, page))
        until = self._clock() + GONE_AFTER
        self._pages[user.id, page] = Here(user.id, user.name or "", selected, until)
        return before is None or before.selected != selected

    def leave(self, user: User, page: str) -> bool:
        return user.id is not None and self._pages.pop((user.id, page), None) is not None

    def others(self, user: User) -> list[Here]:
        """Everyone else's pages, those not heard of for long forgotten."""
        now = self._clock()
        self._pages = {key: here for key, here in self._pages.items() if here.until > now}
        return [here for here in self._pages.values() if here.user_id != user.id]

    def point(self, user: User, lon: float, lat: float) -> None:
        if user.id is None:
            return
        self.last_point += 1
        self._points.append(Point(self.last_point, user.id, user.name or "", lon, lat))

    def points_after(self, user: User, number: int) -> list[Point]:
        return [point for point in self._points if point.number > number and point.user_id != user.id]


presence = Presence()


def people_json(others: list[Here], mine: set[str], theirs: Mapping[str, set[str]]) -> list[dict]:
    """Those who share a layer with someone who sees the layers `mine` (`theirs`: what
    each of them sees), once each, with what they've selected in the layers shared."""
    people: dict[str, dict] = {}
    for here in others:
        if mine.isdisjoint(theirs.get(here.user_id, set())):
            continue
        person = people.setdefault(here.user_id, {"id": here.user_id, "name": here.name, "selected": []})
        for each in here.selected:
            selected = {"layer": each.layer, "item": each.item}
            if each.layer in mine and selected not in person["selected"]:
                person["selected"].append(selected)
    return sorted(people.values(), key=lambda person: person["name"].lower())


def text_id(value: Any, what: str) -> str:
    if not isinstance(value, str) or not 0 < len(value) <= MAX_ID_LENGTH:
        raise HTTPException(400, f"Invalid {what}")
    return value


def read_selected(value: Any) -> tuple[Selected, ...]:
    if not isinstance(value, list) or not all(isinstance(each, dict) for each in value):
        raise HTTPException(400, "Invalid selection")
    return tuple(
        Selected(text_id(each.get("layer"), "layer id"), text_id(each.get("item"), "item id"))
        for each in value[:MAX_SELECTED]
    )


async def say_here(request: Request) -> Response:
    body = await read_json(request)
    user, page = current_user(request), text_id(body.get("page"), "page")
    selected = body.get("selected")
    if selected is None:
        is_news = presence.leave(user, page)
    else:
        is_news = presence.say(user, page, read_selected(selected))
    if is_news:
        bell.ring()
    return Response(status_code=204)


def coordinate(value: Any, limit: float) -> float:
    if isinstance(value, bool) or not isinstance(value, int | float) or not -limit <= value <= limit:
        raise HTTPException(400, "Invalid position")
    return float(value)


async def point_at(request: Request) -> Response:
    body = await read_json(request)
    lon, lat = coordinate(body.get("lon"), 180), coordinate(body.get("lat"), 90)
    presence.point(current_user(request), lon, lat)
    bell.ring()
    return Response(status_code=204)


routes = [
    Route("/userdata/presence", endpoint=say_here, methods=["POST"]),
    Route("/userdata/point", endpoint=point_at, methods=["POST"]),
]
