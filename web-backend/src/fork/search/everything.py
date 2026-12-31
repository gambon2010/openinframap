"""Fork: the search box (search/__init__.py): every search run and ranked together, for
whoever asks: the search's route and the AI programs' tools (../ai/)."""

import asyncio
from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncConnection

from .addresses import search_addresses
from .airports import search_airports
from .buildings import FRANCE_CENTRE, search_buildings
from .communes import search_communes
from .companies import search_companies
from .connection import set_up_connection
from .features import search_features
from .ids import search_ids
from .markers import search_markers
from .matching import Bounds
from .nearby import DEFAULT_KM, search_nearby
from .places import search_places
from .pois import search_pois
from .radio import search_radio_sites
from .ranking import result_tier, sort_key
from .sheets import search_sheets
from .stations import search_plants, search_substations
from .streets import search_streets
from .towers import search_towers
from .units import search_units


@dataclass(frozen=True)
class Asked:
    query: str
    language: str = "en"
    limit: int = 10
    # Where the map is (lon, lat): of equal matches, the nearest.
    near: tuple[float, float] = FRANCE_CENTRE
    # Only what's in there.
    bounds: Bounds | None = None
    # How far "near" reaches in "pharmacie près de Molsheim".
    near_km: float = DEFAULT_KM
    closed_companies: bool = True


async def find(database: AsyncConnection, asked: Asked) -> list[dict]:
    """Everything the query names, best first: a kind near a place when it reads as
    one ("pharmacie près de Molsheim", nearby.py), else every kind of result ranked
    together."""
    await set_up_connection(database)
    results = await search_nearby(database, asked.query, asked.language, asked.near_km, asked.limit)
    return await everything_found(database, asked) if results is None else results


async def everything_found(database: AsyncConnection, asked: Asked) -> list[dict]:
    """Every kind of result, ranked together, the map's bounds kept to when asked: the
    searches ranked by importance look only there; those nearest the map's centre
    first have the ones in view first; each result's point is checked at the end."""
    query, language, limit = asked.query, asked.language, asked.limit
    near, bounds = asked.near, asked.bounds
    async with asyncio.TaskGroup() as tg:
        found = [
            tg.create_task(search_substations(database, query, language, limit, bounds)),
            tg.create_task(search_plants(database, query, language, limit, bounds)),
            tg.create_task(search_places(database, query, language, limit, bounds)),
            tg.create_task(search_features(database, query, language, near, limit, bounds)),
            tg.create_task(search_towers(database, query, limit, bounds)),
            tg.create_task(search_buildings(database, query, limit, near)),
            tg.create_task(search_pois(database, query, language, near, limit)),
            tg.create_task(search_streets(database, query, near, limit)),
            tg.create_task(search_communes(database, query, limit)),
            tg.create_task(search_radio_sites(database, query, limit)),
            tg.create_task(search_addresses(database, query, near, limit)),
            tg.create_task(search_sheets(database, query, limit)),
            tg.create_task(search_airports(database, query, limit)),
            tg.create_task(search_markers(database, query, near, limit)),
            tg.create_task(search_ids(database, query, limit)),
            tg.create_task(search_units(database, query, limit)),
            tg.create_task(search_companies(database, query, near, limit, closed=asked.closed_companies)),
        ]
    results = [row for task in found for row in task.result()]
    if bounds:
        results = [row for row in results if inside(row, bounds)]
    # Best match first (exact, then name prefix, then word, then name + town); for
    # equally good matches big places, then infrastructure, then small places; then
    # the biggest.
    results.sort(key=lambda row: (row["match_rank"], result_tier(row), -sort_key(row)))
    for row in results:
        del row["match_rank"]
    return results[:limit]


def inside(row: dict, bounds: Bounds) -> bool:
    """Whether a result's point is within the bounds."""
    west, south, east, north = bounds
    lon, lat = row["geometry"]["coordinates"][:2]
    return west <= lon <= east and south <= lat <= north
