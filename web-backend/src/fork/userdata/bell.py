"""Fork: tells the open pages' connections (events.py) at once that something happened,
rather than each looking in the database every other second. In this process: the backend
is one (docker-compose.override.yml), and events.py looks now and then all the same."""

from __future__ import annotations

import asyncio


class Bell:
    def __init__(self) -> None:
        self._waiting: set[asyncio.Event] = set()

    def ring(self) -> None:
        for event in self._waiting:
            event.set()

    def listen(self) -> asyncio.Event:
        """An event set at each ring, until `leave`; whoever waits on it clears it."""
        event = asyncio.Event()
        self._waiting.add(event)
        return event

    def leave(self, event: asyncio.Event) -> None:
        self._waiting.discard(event)


bell = Bell()


async def wait_for(event: asyncio.Event, seconds: float) -> bool:
    """Until it's set (True, and cleared for the next time) or the time is up."""
    try:
        await asyncio.wait_for(event.wait(), seconds)
    except TimeoutError:
        return False
    event.clear()
    return True
