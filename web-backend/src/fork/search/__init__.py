"""
Fork: the search box's backend. Registered ahead of upstream's identical route
(src/views/search.py, left as upstream has it), it adds to upstream's search:
word matching ("vianden" finds "Centrale de Vianden"), places (schema/fork/places.sql)
and everything else with a name (schema/fork/search.sql), ranked together.

- connection.py: the database connection's settings, the searches' time limit;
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
- ranking.py: the order of everything found together;
- everything.py: all of them asked at once (the AI programs' tools ask it too).

People aren't in the search box: the directory finds them (../directory/).
"""

import time

from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from ... import Request, get_db
from ..kept_answers import kept_a_moment

# The languages are upstream's (src/views/search.py).
from ...views.search import SEARCH_LANGUAGES
from .buildings import FRANCE_CENTRE
from .connection import says_when_too_long
from .everything import Asked, find
from .matching import Bounds, plain, query_params
from .nearby import DEFAULT_KM, MAX_KM
from .ranking import result_tier, sort_key
from .towers import TOWER_QUERY

__all__ = ["TOWER_QUERY", "plain", "query_params", "result_tier", "routes", "sort_key"]


@kept_a_moment
@says_when_too_long
async def search(request: Request) -> Response:
    """What the query names, best first, as the browser asks for it."""
    database = get_db(request)
    asked = read_request(request)
    start = time.monotonic_ns()
    results = await find(database, asked)
    end = time.monotonic_ns()
    return JSONResponse({"time": (end - start) / 1e9, "results": results})


def read_request(request: Request) -> Asked:
    """What's asked for, kept to the map's bounds when asked ("in view")."""
    query = request.query_params.get("q")
    if not query:
        raise HTTPException(400, "No query provided")
    language = request.query_params.get("lang", "en")
    try:
        limit = max(1, min(int(request.query_params.get("limit", "10")), 100))
    except ValueError:
        raise HTTPException(400, "Invalid limit")
    return Asked(
        query,
        language if language in SEARCH_LANGUAGES else "en",
        limit,
        near=map_centre(request),
        bounds=map_bounds(request),
        near_km=distance_km(request),
        closed_companies=closed_wanted(request),
    )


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


def map_centre(request: Request) -> tuple[float, float]:
    """Where the map is ("near=lon,lat"), else France's middle (buildings.py)."""
    try:
        lon, lat = (float(v) for v in request.query_params["near"].split(","))
    except (KeyError, ValueError):
        return FRANCE_CENTRE
    return lon, lat


routes = [
    Route("/search/typeahead", endpoint=search),
]
