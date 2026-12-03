"""Fork: the search box (search/__init__.py): the shape of a result that isn't a place or
a station, the same from every search (the frontend's BackendSearchResult, types.ts)."""

from typing import Any


def feature_result(
    *,
    source: str,
    kind: str,
    name: str,
    geometry: dict | None,
    match_rank: int,
    subtype: str | None = None,
    local_name: str | None = None,
    operator: str | None = None,
    town: str | None = None,
    **more: Any,
) -> dict:
    """A result of type "feature": what it is (source, kind, subtype), its names, who
    runs it, its town, where it is (None: a person without a place, people.py), how well
    it matched (ranking.py; removed before answering), and what its kind adds (`more`:
    detail, extent, outline, company...)."""
    return {
        "type": "feature",
        "source": source,
        "kind": kind,
        "subtype": subtype,
        "name": name,
        "local_name": local_name,
        "operator": operator,
        "town": town,
        "geometry": geometry,
        "match_rank": match_rank,
        **more,
    }


def point(lon: float, lat: float) -> dict:
    """A GeoJSON point."""
    return {"type": "Point", "coordinates": [lon, lat]}
