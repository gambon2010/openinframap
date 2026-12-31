"""Fork: the AI programs' tools `around` and `details`: what's in a place, by kind, and all
that's known of what's at a point."""

from dataclasses import dataclass
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.concurrency import run_in_threadpool

from ..wikidata_offline import cached_entity
from .areas import Place, circle
from .kinds import ALL_KINDS, POINTS_OF_INTEREST, POWER_LINE, SITES, Kind
from .refusal import Refused

# What `around` says of each thing, when it has it: the rest is `details`'.
SHORT = (
    "name kind what type voltage output source operator operators services use goods tenants "
    "substance metres town commune address category"
).split()
# Of no use to a model: the tables' own numbers, words kept for searching, the map's zooms.
INTERNAL = set("id geometry from_zoom importance name_plain name_town kind_town own_id".split())
# The things `details` tells of each kind.
MOST_OF_A_KIND = 3
# The columns that hold what's known under names of its own.
NESTED = ("tags", "details")
# The commonest kinds of site, and of point of interest, that a count of everything lists.
MOST_OWN_KINDS = 40
WIKIPEDIAS = ("frwiki", "enwiki")
COMMONEST_ONLY = "Rarer kinds aren't listed: ask for one by its name."
LINES_ARE_PIECES = "Power lines are mapped in pieces: several can be one line."


@dataclass(frozen=True)
class Wanted:
    """What's asked for: of these kinds, in this place, and only those that..."""

    kinds: list[Kind]
    place: Place
    min_kv: float | None = None
    # Has these words in something said of it.
    words: str | None = None
    # From where distances are measured (lat, lon).
    centre: tuple[float, float] | None = None
    limit: int = 20


async def around(database: AsyncConnection, wanted: Wanted) -> dict:
    """How many there are, and the nearest (without a centre: by name, or the highest)."""
    total, found = 0, []
    for kind in wanted.kinds:
        count, rows = await things(database, kind, wanted)
        total += count
        found += [short(kind, row) for row in rows]
    if wanted.centre:
        found.sort(key=lambda thing: thing["metres_away"])
    answer = {"place": wanted.place.said, "total": total, "shown": found[: wanted.limit]}
    if any(kind.name == POWER_LINE for kind in wanted.kinds):
        answer["note"] = LINES_ARE_PIECES
    return answer


def in_units_of(kind: Kind, place: Place) -> str:
    """The area as SQL, once for all the things compared with it."""
    return f"ST_Transform({place.sql}, {kind.srid})"


async def things(database: AsyncConnection, kind: Kind, wanted: Wanted) -> tuple[int, list[Any]]:
    """How many of a kind there are, and the first of them."""
    conditions = ["TRUE"]
    parameters = {**kind.parameters, **wanted.place.parameters, "limit": wanted.limit}
    if wanted.min_kv is not None:
        if kind.kilovolts is None:
            raise Refused(f"A {kind.name} has no voltage here: leave min_kv out.")
        conditions.append(f"{kind.kilovolts} >= :min_kv")
        parameters["min_kv"] = wanted.min_kv
    if wanted.words:
        conditions.append("unaccent((to_jsonb(t) - 'geometry')::text) ILIKE '%' || unaccent(:words) || '%'")
        parameters["words"] = wanted.words
    away, order = "NULL::float", kind.order
    if wanted.centre:
        order = "away"
        parameters["lat"], parameters["lon"] = wanted.centre
        away = """ST_Distance(ST_Transform(t.geometry, 4326)::geography,
                              ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography)"""
    rows = (
        await database.execute(
            text(
                f"""WITH asked AS MATERIALIZED (SELECT {in_units_of(kind, wanted.place)} AS area),
                    -- The place first: a voltage read from every substation of France takes 15 s.
                    there AS MATERIALIZED (
                        SELECT t.* FROM {kind.table} t, asked
                         WHERE {kind.condition}
                           AND ST_Intersects(t.geometry, asked.area)
                    ),
                    found AS (
                        SELECT t AS thing, t.geometry, {away} AS away, count(*) OVER () AS total
                          FROM there t WHERE {" AND ".join(conditions)}
                         ORDER BY {order} NULLS LAST LIMIT :limit
                    )
                    SELECT to_jsonb(thing) - 'geometry' AS about, away, total,
                           ST_X(point) AS lon, ST_Y(point) AS lat
                      FROM found, ST_Transform(ST_PointOnSurface(geometry), 4326) AS point"""
            ),
            parameters,
        )
    ).all()
    return (rows[0].total if rows else 0), list(rows)


async def counts(database: AsyncConnection, place: Place) -> dict:
    """How many of every kind; of critical sites and points of interest, by their own."""
    found: dict[str, int] = {}
    parameters = place.parameters
    own_kind = {SITES.name: "t.kind", POINTS_OF_INTEREST.name: "t.what"}
    for kind in ALL_KINDS:
        rows = await database.execute(
            text(
                f"""WITH asked AS MATERIALIZED (SELECT {in_units_of(kind, place)} AS area)
                    SELECT {own_kind.get(kind.name, "CAST(:name AS text)")} AS kind, count(*) AS total
                      FROM {kind.table} t, asked
                     WHERE {kind.condition}
                       AND ST_Intersects(t.geometry, asked.area)
                     GROUP BY 1 ORDER BY 2 DESC LIMIT {MOST_OWN_KINDS}"""
            ),
            parameters if kind.name in own_kind else {**parameters, "name": kind.name},
        )
        for row in rows:
            found[row.kind] = found.get(row.kind, 0) + row.total
    return {"place": place.said, "counts": found, "note": COMMONEST_ONLY}


def about(row: Any) -> dict:
    """What's known of a thing, its OpenStreetMap tags and official details with the rest."""
    known = dict(row.about)
    for more in NESTED:
        known |= known.pop(more, None) or {}
    return {
        key: value for key, value in known.items() if key not in INTERNAL and value not in (None, "", [], {})
    }


def where(row: Any) -> dict:
    return {"lat": round(row.lat, 5), "lon": round(row.lon, 5)}


def short(kind: Kind, row: Any) -> dict:
    known = about(row)
    said = {key: known[key] for key in SHORT if key in known}
    # Its own kind (a hospital's) says more than ours.
    thing = {"is": kind.name, **said, **where(row)}
    if row.away is not None:
        thing["metres_away"] = round(row.away)
    return thing


async def details(database: AsyncConnection, lat: float, lon: float, metres: float) -> list[dict]:
    """All that's known of what's at a point, the nearest first."""
    wanted = Wanted([], circle((lat, lon), metres / 1000), centre=(lat, lon), limit=MOST_OF_A_KIND)
    found = []
    for kind in ALL_KINDS:
        _, rows = await things(database, kind, wanted)
        for row in rows:
            known = about(row)
            articles = await run_in_threadpool(wikipedia, known.get("wikidata"))
            found.append({"is": kind.name, **where(row), "metres_away": round(row.away), **known, **articles})
    return sorted(found, key=lambda thing: thing["metres_away"])


def wikipedia(wikidata_id: str | None) -> dict:
    """Its articles' titles, for whoever has a wiki to read them in."""
    entity = cached_entity(wikidata_id) if wikidata_id else None
    links = (entity or {}).get("sitelinks") or {}
    titles = {wiki.removesuffix("wiki"): links[wiki]["title"] for wiki in WIKIPEDIAS if wiki in links}
    return {"wikipedia": titles} if titles else {}
