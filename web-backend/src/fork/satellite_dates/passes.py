"""Fork: what is asked of the catalogue and its images, for an area: the passes of a
period, how one looks, one kept whole."""

from __future__ import annotations

import asyncio
from collections import OrderedDict
from datetime import date

import numpy as np
from starlette.concurrency import run_in_threadpool

from .catalogue import Scene, scenes_over
from .clouds import Look, look_at
from .cut import Pixels, mask_of, picture_of
from .squares import SQUARE_PIXELS, Area
from .store import Store

CLOUDS_PIXELS = 64  # enough to measure clouds; single roofs don't count as white
LOOK_PIXELS = 3 * CLOUDS_PIXELS  # of the small pictures
LOOKS_AT_ONCE = 6
SCENES_REMEMBERED = 2000  # days: a few years of a few areas


class NoPass(Exception):
    """Sentinel-2 has no image of the area that day."""


class Passes:
    def __init__(self, store: Store) -> None:
        self.store = store
        self.scenes: OrderedDict[tuple[Area, date], list[Scene]] = OrderedDict()
        self.looking = asyncio.Semaphore(LOOKS_AT_ONCE)

    async def between(self, area: Area, first: date, last: date) -> dict[date, list[Scene]]:
        found = await scenes_over(area, first, last)
        for day, scenes in found.items():
            self.scenes[area, day] = scenes
        while len(self.scenes) > SCENES_REMEMBERED:
            self.scenes.popitem(last=False)
        return found

    async def of_day(self, area: Area, day: date) -> list[Scene]:
        if (area, day) not in self.scenes:
            await self.between(area, day, day)
        scenes = self.scenes.get((area, day))
        if not scenes:
            raise NoPass(day)
        return scenes

    async def look(self, area: Area, day: date) -> Look:
        """Measured the first time, then kept with its small picture."""
        kept = await run_in_threadpool(self.store.look, area, day)
        if kept:
            return kept
        scenes = await self.of_day(area, day)
        async with self.looking:
            return await run_in_threadpool(self.take_look, area, day, scenes)

    def take_look(self, area: Area, day: date, scenes: list[Scene]) -> Look:
        picture = picture_of([scene.picture_url for scene in scenes], area, LOOK_PIXELS)
        mask = mask_of([scene.mask_url for scene in scenes], area, CLOUDS_PIXELS)
        look = look_at(mask, averaged(picture, CLOUDS_PIXELS))
        self.store.keep_look(area, day, look, picture)
        return look

    async def download(self, area: Area, day: date) -> None:
        """The day's squares of the area, those not here yet."""
        if await run_in_threadpool(self.store.has, area, day):
            return
        scenes = await self.of_day(area, day)
        await run_in_threadpool(self.fetch, area, day, scenes)

    def fetch(self, area: Area, day: date, scenes: list[Scene]) -> None:
        files = [scene.picture_url for scene in scenes]
        for part in self.store.missing(area, day):
            self.store.keep(part, day, picture_of(files, part, part.across * SQUARE_PIXELS))


def averaged(picture: Pixels, pixels: int) -> Pixels:
    """`pixels` wide, each the average of those it replaces."""
    step = picture.shape[-1] // pixels
    blocks = picture.reshape(picture.shape[0], pixels, step, pixels, step)
    return blocks.mean(axis=(2, 4)).astype(np.uint8)
