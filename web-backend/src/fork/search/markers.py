"""Fork: the search box (search/__init__.py): what's found by a number on a road or a
railway (schema/fork/search-markers.sql: search_marker): a road distance marker ("D422
PR12", "PR 12 D 422"), a motorway exit ("sortie 4 A35", "A35 exit 4"), a railway
kilometre point ("PK 412.3", "PK 412 Strasbourg") or a level crossing ("PN 42", "PN 42
Molsheim"), the words after a PK or PN being its line's or town's; the nearest to the
map's centre first."""

import json
import re
from dataclasses import dataclass, field
from typing import Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .matching import plain, table_exists

# A road's number as typed ("D422", "D 422", "RN 4", "A35"); the database makes it a key
# (oim_road_key).
ROAD = r"(?P<road>(?:r?[adnmce]|rd|rn)\s*\d+[a-z]?\d*)"
WORDS = r"(?:\s+(?P<words>.+))?"
PATTERNS = [
    ("road_marker", re.compile(rf"^{ROAD}\s*,?\s*(?:pr|borne)\s*(?P<number>\d+)$")),
    ("road_marker", re.compile(rf"^(?:pr|borne)\s*(?P<number>\d+)\s*,?\s*{ROAD}$")),
    ("motorway_exit", re.compile(rf"^(?:sortie|exit|echangeur)\s*(?:n°|no)?\s*(?P<number>\w+)\s+{ROAD}$")),
    (
        "motorway_exit",
        re.compile(rf"^{ROAD}\s*,?\s*(?:sortie|exit|echangeur)\s*(?:n°|no)?\s*(?P<number>\w+)$"),
    ),
    ("rail_marker", re.compile(rf"^pk\s*(?P<number>\d+(?:[.,]\d+)?){WORDS}$")),
    ("level_crossing", re.compile(rf"^pn\s*(?:n°|no)?\s*(?P<number>\w+){WORDS}$")),
]

FOUND = """
    SELECT kind, road, number, name, line_code, line_name, town, ST_AsGeoJSON(geometry) AS geometry
      FROM search_marker
     WHERE kind = :kind AND {condition}
     ORDER BY geometry <-> ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)
     LIMIT :limit
"""
# Each kind's condition on its number (and road): a PR or exit on that road; a PK of
# that value (typed whole, "412": anywhere in that kilometre); a PN of that number.
CONDITIONS = {
    "road_marker": "road_key = oim_road_key(:road) AND value = :value",
    "motorway_exit": "road_key = oim_road_key(:road) AND lower(number) = :number",
    "rail_marker": "value >= :value AND value < :value_end",
    "level_crossing": "lower(number) = :number",
}
# How far a kilometre point typed with decimals reaches ("412.3": 412.3 to 412.4).
PK_STEP_TYPED = 0.1


@dataclass(frozen=True)
class MarkerQuery:
    kind: str
    number: str  # as typed, lower case
    road: Optional[str] = None
    words: list[str] = field(default_factory=list)  # a PK's or PN's line or town


def parse(query: str) -> Optional[MarkerQuery]:
    """What a query asks for, None if it isn't one of these."""
    asked = plain(query).strip()
    for kind, pattern in PATTERNS:
        found = pattern.match(asked)
        if found:
            parts = found.groupdict()
            words = (parts.get("words") or "").split()
            return MarkerQuery(kind, parts["number"].replace(",", "."), parts.get("road"), words)
    return None


async def search_markers(
    database: AsyncConnection, query: str, near: tuple[float, float], limit: Optional[int] = 10
) -> list[dict]:
    """The markers, exits and crossings the query asks for, the nearest `near` first."""
    asked = parse(query)
    if asked is None or not await table_exists(database, "search_marker"):
        return []
    condition, params = condition_and_params(asked)
    sql = FOUND.format(condition=condition)
    rows = await database.execute(
        text(sql), {**params, "kind": asked.kind, "lon": near[0], "lat": near[1], "limit": limit}
    )
    return [result(row._mapping) for row in rows]


def condition_and_params(asked: MarkerQuery) -> tuple[str, dict]:
    """The SQL condition for what's asked, the words after a PK or PN included."""
    params: dict = {"road": asked.road, "number": asked.number}
    if asked.kind in ("road_marker", "rail_marker"):
        params["value"] = float(asked.number)
        params["value_end"] = float(asked.number) + kilometre_reach(asked.number)
    conditions = [CONDITIONS[asked.kind]]
    for i, word in enumerate(asked.words):
        params[f"word{i}"] = r"\m" + re.escape(word)
        conditions.append(f"words ~ :word{i}")
    return " AND ".join(conditions), params


def kilometre_reach(number: str) -> float:
    """How far a typed kilometre point reaches: the whole kilometre, else a tenth."""
    return PK_STEP_TYPED if "." in number else 1.0


def result(row) -> dict:
    """A result in the shape the others have (features.py): named by its road or line
    and number, its line's name the detail."""
    return {
        "type": "feature",
        "source": "osm",
        "kind": row["kind"],
        "subtype": None,
        "name": label(row),
        "local_name": None,
        "operator": None,
        "town": row["town"],
        "detail": row["line_name"] or row["line_code"],
        "geometry": json.loads(row["geometry"]),
        "match_rank": 0,
    }


def label(row) -> str:
    """Its name in the list: "D 422 · PR 12", "A 35 · exit 4 (Porte de Goulaine)", "PK 412.3", "PN 42"."""
    number = row["number"] or ""
    kind = row["kind"]
    if kind == "road_marker":
        return f"{row['road']} · PR {number}"
    if kind == "motorway_exit":
        named = f" ({row['name']})" if row["name"] else ""
        return f"{row['road'] or ''} · exit {number}{named}".strip(" ·")
    if kind == "rail_marker":
        return f"PK {number}"
    return f"PN {number}"
