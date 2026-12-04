"""
Fork: the search box's backend. Registered ahead of upstream's identical route
(src/views/search.py, left as upstream has it), it adds to upstream's search:
word matching ("vianden" finds "Centrale de Vianden"), places (schema/fork/places.sql)
and everything else with a name (schema/fork/search.sql), ranked together.

- matching.py: matching a query in SQL, accents left out;
- stations.py, places.py, features.py, towers.py, buildings.py (numbers), pois.py
  (points of interest), streets.py (streets, waters, bridges, tunnels, peaks),
  communes.py (communes by code and postcode, neighbourhoods): one search per kind;
- radio.py: radio sites by their ANFR numbers, addresses.py: addresses, companies.py:
  companies' establishments, sheets.py: IGN's 1:25 000 sheets (the extra data);
- airports.py: airports and airfields by their ICAO and IATA codes;
- ids.py: OpenStreetMap and Wikidata ids; units.py: the Army's units at their garrisons;
- markers.py: road distance markers, motorway exits, railway kilometre points, level
  crossings, by their numbers;
- nearby.py: a kind near a place ("pharmacie près de Molsheim"), searched apart;
- results.py: the shape of a result every search but places and stations gives;
- ranking.py: the order of everything found together.

People aren't in the search box: people.py finds them by name (officers.py: those
running companies; elected.py: the elected officials), at its own route.
"""

import asyncio
import time

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from ... import Request, get_db
from ...util import cache_for

# The languages are upstream's (src/views/search.py).
from ...views.search import SEARCH_LANGUAGES
from .features import search_features
from .matching import Bounds, plain, query_params
from .places import search_places
from .ranking import result_tier, sort_key
from .stations import search_plants, search_substations
from .towers import TOWER_QUERY, search_towers
from .buildings import FRANCE_CENTRE, search_buildings
from .pois import search_pois
from .streets import search_streets
from .communes import search_communes
from .nearby import DEFAULT_KM, MAX_KM, search_nearby
from .radio import search_radio_sites
from .addresses import search_addresses
from .companies import search_companies
from .people import search_people
from .sheets import search_sheets
from .airports import search_airports
from .markers import search_markers
from .ids import search_ids
from .units import search_units

__all__ = ["TOWER_QUERY", "plain", "query_params", "result_tier", "routes", "sort_key"]


@cache_for(86400)
async def search(request: Request) -> Response:
    """Everything the query names, best first: a kind near a place when it reads as
    one ("pharmacie près de Molsheim", nearby.py), else every kind of result ranked
    together, kept to the map's bounds when asked ("in view")."""
    database = get_db(request)
    query, language, limit = read_request(request)
    start = time.monotonic_ns()
    await set_up_connection(database)
    results = await search_nearby(database, query, language, distance_km(request), limit)
    if results is None:
        results = await everything_found(database, query, language, request, limit)
    end = time.monotonic_ns()
    return JSONResponse({"time": (end - start) / 1e9, "results": results})


@cache_for(86400)
async def people(request: Request) -> Response:
    """The people the query names (people.py)."""
    database = get_db(request)
    query, _, limit = read_request(request)
    await set_up_connection(database)
    near, closed = map_centre(request), closed_wanted(request)
    return JSONResponse({"results": await search_people(database, query, near, limit, closed=closed)})


# Each search's SQL planned with the words searched, never a plan reused for any words:
# after a few runs PostgreSQL may keep a "generic" plan for a prepared statement, and
# for the companies' words (37 million rows) it walked them all from the map's centre
# (5 minutes for "LFST" where the words' index takes 18 ms).
PLAN_WITH_THE_VALUES = "SET plan_cache_mode = force_custom_plan"
# Room for the full-text indexes' matches: with PostgreSQL's 4 MB a common name's ("jean
# martin") are kept as whole pages, every row in them checked again (28 s, now 0.4 s).
ROOM_FOR_MATCHES = "SET work_mem = '64MB'"

# PostgreSQL compiles the queries it expects to be long: 0.3 s lost on searches that take
# less ("jean martin": 0.4 s, 0.06 s without).
NO_COMPILING = "SET jit = off"


async def set_up_connection(database: AsyncConnection) -> None:
    """This connection's settings for the searches (they stay so: pooled)."""
    await database.execute(text(PLAN_WITH_THE_VALUES))
    await database.execute(text(ROOM_FOR_MATCHES))
    await database.execute(text(NO_COMPILING))


def read_request(request: Request) -> tuple[str, str, int]:
    """The query, its language and how many results at most."""
    query = request.query_params.get("q")
    if not query:
        raise HTTPException(400, "No query provided")
    language = request.query_params.get("lang", "en")
    if language not in SEARCH_LANGUAGES:
        language = "en"
    try:
        limit = max(1, min(int(request.query_params.get("limit", "10")), 100))
    except ValueError:
        raise HTTPException(400, "Invalid limit")
    return query, language, limit


async def everything_found(
    database: AsyncConnection, query: str, language: str, request: Request, limit: int
) -> list[dict]:
    """Every kind of result, ranked together, the map's bounds kept to when asked: the
    searches ranked by importance look only there; those nearest the map's centre
    first have the ones in view first; each result's point is checked at the end."""
    near = map_centre(request)
    bounds = map_bounds(request)
    async with asyncio.TaskGroup() as tg:
        found = [
            tg.create_task(search_substations(database, query, language, limit, bounds)),
            tg.create_task(search_plants(database, query, language, limit, bounds)),
            tg.create_task(search_places(database, query, language, limit, bounds)),
            tg.create_task(search_features(database, query, language, limit, bounds)),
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
            tg.create_task(search_companies(database, query, near, limit, closed=closed_wanted(request))),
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


def distance_km(request: Request) -> float:
    """How far "near" reaches ("near_km": Settings → Search), else nearby.py's default."""
    try:
        return max(0.1, min(float(request.query_params["near_km"]), MAX_KM))
    except (KeyError, ValueError):
        return DEFAULT_KM


def closed_wanted(request: Request) -> bool:
    """Whether closed companies are found too ("closed=0": Settings → Search hides them)."""
    return request.query_params.get("closed") != "0"


def map_bounds(request: Request) -> Bounds | None:
    """The map's bounds when only what's in view is asked for ("bounds=west,south,east,north")."""
    try:
        west, south, east, north = (float(v) for v in request.query_params["bounds"].split(","))
    except (KeyError, ValueError):
        return None
    return west, south, east, north


def inside(row: dict, bounds: Bounds) -> bool:
    """Whether a result's point is within the bounds."""
    west, south, east, north = bounds
    lon, lat = row["geometry"]["coordinates"][:2]
    return west <= lon <= east and south <= lat <= north


def map_centre(request: Request) -> tuple[float, float]:
    """Where the map is ("near=lon,lat"), else France's middle (buildings.py)."""
    try:
        lon, lat = (float(v) for v in request.query_params["near"].split(","))
    except (KeyError, ValueError):
        return FRANCE_CENTRE
    return lon, lat


routes = [
    Route("/search/typeahead", endpoint=search),
    Route("/search/people", endpoint=people),
]
