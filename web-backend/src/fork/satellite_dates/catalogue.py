"""Fork: when Sentinel-2 passed over an area, and where its images are: the Earth Search
catalogue (free, no account), whose images are Amazon's open data."""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from typing import Any

import httpx
import shapely

from .squares import Area

SEARCH_URL = "https://earth-search.aws.element84.com/v1/search"
COLLECTION = "sentinel-2-l2a"
# Generic: nothing about who asks.
USER_AGENT = "offline-map/1.0"
TIMEOUT = httpx.Timeout(60, connect=15)
PER_PAGE = 100


@dataclass(frozen=True)
class Scene:
    """One of the 110 km images of a pass."""

    id: str
    day: date
    cloud: float  # per cent, over the whole of it
    picture_url: str
    mask_url: str
    share: float  # how much of the area it has, 0 to 1


async def scenes_over(area: Area, first: date, last: date) -> dict[date, list[Scene]]:
    """By day, the latest first; a day's, the one with most of the area first."""
    question: dict[str, Any] | None = {
        "collections": [COLLECTION],
        "bbox": list(area.degrees),
        "datetime": f"{first}T00:00:00Z/{last}T23:59:59Z",
        "sortby": [{"field": "properties.datetime", "direction": "desc"}],
        "limit": PER_PAGE,
    }
    items: list[dict[str, Any]] = []
    async with httpx.AsyncClient(headers={"User-Agent": USER_AGENT}, timeout=TIMEOUT) as client:
        while question:
            answer = await client.post(SEARCH_URL, json=question)
            answer.raise_for_status()
            page = answer.json()
            items += page["features"]
            question = next((link["body"] for link in page["links"] if link["rel"] == "next"), None)
    return by_day([scene_of(item, area) for item in items])


def by_day(scenes: list[Scene]) -> dict[date, list[Scene]]:
    days: dict[date, list[Scene]] = defaultdict(list)
    for scene in scenes:
        if scene.share > 0:
            days[scene.day].append(scene)
    for each in days.values():
        # By name too: the same order each time, so the same picture.
        each.sort(key=lambda scene: (-scene.share, scene.id))
    return dict(sorted(days.items(), reverse=True))


def scene_of(item: dict[str, Any], area: Area) -> Scene:
    wanted = shapely.box(*area.degrees)
    footprint = shapely.make_valid(shapely.geometry.shape(item["geometry"]))
    return Scene(
        id=item["id"],
        day=date.fromisoformat(item["properties"]["datetime"][:10]),
        cloud=float(item["properties"].get("eo:cloud_cover") or 0),
        picture_url=item["assets"]["visual"]["href"],
        mask_url=item["assets"]["scl"]["href"],
        share=footprint.intersection(wanted).area / wanted.area,
    )
