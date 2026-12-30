"""Fork: the satellite images being downloaded, in the background, one day at a time
whichever place asked. A day that can't be had is left to download: asked again by the
person, nothing is by itself."""

from __future__ import annotations

import asyncio
from collections.abc import Collection
from dataclasses import dataclass, field
from datetime import date

import httpx
from rasterio.errors import RasterioError  # type: ignore[import-untyped]

from .passes import NoPass, Passes
from .places import Place
from .squares import Area


@dataclass
class Progress:
    """A place's downloads since it was last asked for some."""

    area: Area
    waiting: list[date] = field(default_factory=list)
    done: int = 0
    total: int = 0
    # Why the last one failed: "offline", "none" (no image that day), "disk".
    trouble: str | None = None


class Downloads:
    def __init__(self, passes: Passes) -> None:
        self.passes = passes
        self.places: dict[int, Progress] = {}
        self.running: asyncio.Task[None] | None = None

    def ask(self, place: Place, days: Collection[date]) -> None:
        """The latest days first."""
        progress = self.places.get(place.id)
        if progress is None or not progress.waiting:
            progress = self.places[place.id] = Progress(place.area)
        new = set(days) - set(progress.waiting)
        progress.waiting = sorted([*progress.waiting, *new], reverse=True)
        progress.total += len(new)
        if self.running is None or self.running.done():
            self.running = asyncio.create_task(self.run())

    def stop(self, place_id: int) -> None:
        """The day being downloaded is finished, the others are left."""
        self.places.pop(place_id, None)

    def forget(self, place_id: int, day: date) -> None:
        progress = self.places.get(place_id)
        if progress and day in progress.waiting:
            progress.waiting.remove(day)
            progress.total -= 1

    async def run(self) -> None:
        while progress := next((each for each in self.places.values() if each.waiting), None):
            day = progress.waiting[0]
            trouble = await self.download(progress.area, day)
            if day in progress.waiting:
                progress.waiting.remove(day)
            if trouble is None:
                progress.done += 1
                continue
            progress.trouble = trouble
            if trouble != "none":
                # The others would fail too.
                progress.waiting.clear()

    async def download(self, area: Area, day: date) -> str | None:
        """What went wrong; None: nothing."""
        try:
            await self.passes.download(area, day)
        except NoPass:
            return "none"
        except (httpx.HTTPError, RasterioError):
            return "offline"
        except OSError:
            return "disk"
        return None
