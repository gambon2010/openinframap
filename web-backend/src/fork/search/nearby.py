"""Fork: the search box (search/__init__.py): a kind near a place ("pharmacie près de
Molsheim", "hospital near Colmar", "gendarmerie à Sélestat", "pharmacie à 5 km de
Molsheim", "hospital within 50 km of Colmar"): the place found as the search finds
places, then the points of interest and critical sites of that kind around it, the
nearest first, within a distance (typed, else the one asked for: Settings → Search,
20 km at first). A query that doesn't name a known kind and a place isn't one."""

import json
import math
import re
from dataclasses import dataclass
from typing import Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .matching import plain, table_exists
from .places import search_places

# The distance when none is given (km): the frontend's setting's first value.
DEFAULT_KM = 20.0
# The farthest asked for (km): further, "near" means nothing.
MAX_KM = 200.0
KM = r"(?P<km>\d+(?:[.,]\d+)?)\s*km"
# The ways of saying it, in French and English, any case: the distance typed, else a
# word for "near". The place is kept as typed (the places' search compares accents).
PATTERNS = [
    re.compile(rf"^(?P<kind>.+?)\s+[aà]\s+{KM}\s+(?:de|du|des|d')\s*(?P<place>.+)$", re.IGNORECASE),
    re.compile(rf"^(?P<kind>.+?)\s+within\s+{KM}\s+of\s+(?P<place>.+)$", re.IGNORECASE),
    re.compile(
        r"^(?P<kind>.+?)\s+(?:pr[eè]s\s+d[eu]|autour\s+d[eu]|near|around|[aà]|in)\s+(?P<place>.+)$",
        re.IGNORECASE,
    ),
]


@dataclass(frozen=True)
class NearbyQuery:
    kind: str  # lower case without accents ("hopital")
    place: str  # as typed ("Sélestat")
    km: Optional[float]  # typed, else None


def parse(query: str) -> Optional[NearbyQuery]:
    """The kind, place and distance a query names, None if it isn't one of these
    forms (whether the kind is known is checked against the database)."""
    for pattern in PATTERNS:
        found = pattern.match(query.strip())
        if found:
            km = found.groupdict().get("km")
            distance = min(float(km.replace(",", ".")), MAX_KM) if km else None
            return NearbyQuery(plain(found["kind"]).strip(), found["place"].strip(), distance)
    return None


# The kinds a word names: the points of interest's (search_poi's "what"), the sites'
# (site_feature's "kind") and the radio sites' services (extra.radio_site's), by their
# French and English words, singular or plural ("pharmacies", "relais").
KINDS = """
    SELECT 'poi' AS source, what AS kind FROM poi_kind_word
     WHERE lower(unaccent(fr)) IN (:word, :singular) OR lower(en) IN (:word, :singular)
    UNION
    SELECT 'site', kind FROM site_kind_word
     WHERE lower(unaccent(fr)) IN (:word, :singular) OR lower(en) IN (:word, :singular)
    UNION
    SELECT 'radio', service FROM extra.radio_service_word
     WHERE lower(unaccent(fr)) IN (:word, :singular) OR lower(en) IN (:word, :singular)
"""
# Those kinds around a point (degrees), within metres, the nearest first: the
# points of interest's and the sites' (site_feature: map units, real metres through
# oim_units, as the build's SQL does).
AROUND = """
    WITH here AS (SELECT ST_SetSRID(ST_MakePoint(:lon, :lat), 4326) AS p),
    nearest AS (
        SELECT * FROM (
            SELECT name, what AS kind, 'poi' AS source, town, geometry,
                   ST_DistanceSphere(geometry, here.p) AS metres
              FROM search_poi, here
             WHERE what = ANY(:poi_kinds) AND geometry && ST_Expand(here.p, :degrees)
            UNION ALL
            SELECT s.name, s.kind, 'site', NULL, ST_Transform(ST_PointOnSurface(s.geometry), 4326),
                   ST_DistanceSphere(ST_Transform(ST_PointOnSurface(s.geometry), 4326), here.p)
              FROM site_feature s, here
             WHERE s.kind = ANY(:site_kinds)
               AND s.geometry && ST_Transform(ST_Expand(here.p, :degrees), 3857)
            UNION ALL
            -- A radio site: named by its operators.
            SELECT array_to_string(r.operators, ', '), r.service, 'radio', NULL,
                   ST_Transform(r.geometry, 4326),
                   ST_DistanceSphere(ST_Transform(r.geometry, 4326), here.p)
              FROM extra.radio_site r, here
             WHERE r.services && CAST(:radio_services AS text[])
               AND r.geometry && ST_Transform(ST_Expand(here.p, :degrees), 3857)
        ) found
         WHERE metres <= :metres
         ORDER BY metres
         LIMIT :limit
    )
    -- A site's commune, looked up for the few kept (points of interest have theirs).
    SELECT n.name, n.kind, n.source, n.metres, ST_AsGeoJSON(n.geometry) AS geometry,
           coalesce(n.town, (SELECT c.name FROM extra.commune c
                              WHERE c.geometry && ST_Transform(n.geometry, 3857)
                                AND ST_Intersects(c.geometry, ST_Transform(n.geometry, 3857))
                                AND NOT extra.is_arrondissement(c.code)
                              LIMIT 1)) AS town
      FROM nearest n
     ORDER BY n.metres
"""


async def search_nearby(
    database: AsyncConnection, query: str, language: str, default_km: float, limit: int
) -> Optional[list[dict]]:
    """The results of a "kind near a place" query, the nearest first; None if the query
    isn't one (the usual search then)."""
    asked = parse(query)
    if asked is None or not await table_exists(database, "site_kind_word"):
        return None
    kinds = await kinds_named(database, asked.kind)
    if not any(kinds.values()):
        return None
    places = await search_places(database, asked.place, language, 1)
    if not places:
        return None
    place = places[0]
    lon, lat = place["geometry"]["coordinates"]
    km = asked.km or default_km
    rows = await database.execute(
        text(AROUND),
        {
            "lon": lon,
            "lat": lat,
            "degrees": degrees_around(km, lat),
            "metres": km * 1000,
            "poi_kinds": kinds["poi"],
            "site_kinds": kinds["site"],
            "radio_services": kinds["radio"],
            "limit": limit,
        },
    )
    return [result(row._mapping, place["name"]) for row in rows]


async def kinds_named(database: AsyncConnection, word: str) -> dict[str, list[str]]:
    """The kinds a word names, by source: points of interest ("poi"), sites ("site"),
    radio sites' services ("radio")."""
    singular = word[:-1] if word.endswith(("s", "x")) else word
    rows = await database.execute(text(KINDS), {"word": word, "singular": singular})
    found: dict[str, list[str]] = {"poi": [], "site": [], "radio": []}
    for row in rows:
        found[row._mapping["source"]].append(row._mapping["kind"])
    return found


def degrees_around(km: float, lat: float) -> float:
    """How many degrees a box around a point must reach to hold `km` in every
    direction (longitude degrees shrink towards the poles)."""
    shrink = max(0.05, abs(math.cos(math.radians(lat))))
    return km / 111.0 / shrink


# Each source's result: its "source" and "kind" as the frontend reads them (the
# points of interest's and radio sites' own kind is their subtype).
RESULT_SOURCE = {"poi": ("osm", "poi"), "site": ("site", None), "radio": ("extra", "radio_site")}


def result(row, place: str) -> dict:
    """A result in the shape the others have (features.py, pois.py), with how far it is
    from the place asked for."""
    source, kind = RESULT_SOURCE[row["source"]]
    return {
        "type": "feature",
        "source": source,
        "kind": kind or row["kind"],
        "subtype": row["kind"] if kind else None,
        "name": row["name"] or "",
        "local_name": None,
        "operator": None,
        "town": row["town"],
        "geometry": json.loads(row["geometry"]),
        "distance": {"metres": round(row["metres"]), "from": place},
        "match_rank": 0,
    }
