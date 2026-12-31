"""Fork: the reaches asked for, computed one at a time (each takes every processor) and
kept a while, so the same question again is answered at once. The map asks again every half
second until it's ready; when it stops asking (the radio was moved, the window closed), the
computation stops too."""

from __future__ import annotations

import logging
import threading
import time
from collections import OrderedDict
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field

from .clutter import Progress
from .picture import Picture

log = logging.getLogger(__name__)

KEPT = 100  # pictures of 20 to 100 KB
FORGOTTEN_AFTER = 5.0  # seconds without being asked for


class NotWanted(Exception):
    """Nobody waits for this computation any more."""


@dataclass
class Computation:
    progress: float = 0.0
    result: Answer | None = None
    failed: bool = False
    asked_at: float = field(default_factory=time.monotonic)

    def advance(self, share: float) -> None:
        if time.monotonic() - self.asked_at > FORGOTTEN_AFTER:
            raise NotWanted
        self.progress = share


@dataclass(frozen=True)
class Answer:
    picture: Picture
    cut_short: bool


class Computations:
    def __init__(self) -> None:
        self.known: OrderedDict[str, Computation] = OrderedDict()
        self.lock = threading.Lock()
        self.worker = ThreadPoolExecutor(1, thread_name_prefix="radio")

    def ask(self, key: str, compute: Callable[[Progress], Answer]) -> Computation:
        """The computation of this question, started if it isn't."""
        with self.lock:
            asked = self.known.get(key)
            if asked is None:
                asked = self.known[key] = Computation()
                self.worker.submit(self.run, key, asked, compute)
            asked.asked_at = time.monotonic()
            self.known.move_to_end(key)
            self.drop_oldest()
            return asked

    def run(self, key: str, asked: Computation, compute: Callable[[Progress], Answer]) -> None:
        try:
            asked.advance(0.0)  # it may have waited behind another, forgotten meanwhile
            asked.result = compute(asked.advance)
        except NotWanted:
            with self.lock:
                self.known.pop(key, None)
        except Exception:  # noqa: BLE001 — said to whoever asks, and logged: the next one still runs
            log.exception("Radio reach not computed")
            asked.failed = True

    def forget(self, key: str) -> None:
        """A failed one, once said: asked again, it's tried again."""
        with self.lock:
            self.known.pop(key, None)

    def drop_oldest(self) -> None:
        for key in [k for k, c in self.known.items() if c.result][: max(0, len(self.known) - KEPT)]:
            del self.known[key]

    def picture(self, key: str) -> Picture | None:
        with self.lock:
            asked = self.known.get(key)
        return asked.result.picture if asked and asked.result else None
