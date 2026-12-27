"""Fork: the latest directory searches, kept in memory: a map asks for its tiles one by
one, all from the same search. The oldest are dropped first; one dropped is run again."""

from __future__ import annotations

import asyncio
from collections import OrderedDict
from collections.abc import Awaitable, Callable

from .found import Found

# All of them together (the largest one takes about 320 MB).
MOST_BYTES = 600_000_000


class KeptSearches:
    def __init__(self, most_bytes: int = MOST_BYTES) -> None:
        self.most_bytes = most_bytes
        self.found: OrderedDict[str, Found] = OrderedDict()
        # The searches being run: whoever asks for one meanwhile waits for it.
        self.running: dict[str, asyncio.Lock] = {}

    async def get(self, key: str, search: Callable[[], Awaitable[Found]]) -> Found:
        """The search of that key, run now if it isn't kept."""
        if key not in self.found:
            async with self.running.setdefault(key, asyncio.Lock()):
                if key not in self.found:
                    self.keep(key, await search())
            self.running.pop(key, None)
        self.found.move_to_end(key)
        return self.found[key]

    def keep(self, key: str, found: Found) -> None:
        self.found[key] = found
        while len(self.found) > 1 and sum(one.bytes for one in self.found.values()) > self.most_bytes:
            self.found.popitem(last=False)
