"""Fork: the railways (zooms 6 to 15), for a background map's companion
(zoomed_out.py), layer LAYER, from <area>.railways.osm.pbf: the area's railway lines
cut out of its OpenStreetMap extract (scripts/offline_maps/extract.py).

The background map has railways only from zoom 11, all alike. OpenStreetMap says
more, which decides how a line is drawn (its rank) and from which zoom:

    main     high-speed, or usage=main            from zoom 6 (drawn like motorways)
    branch   usage=branch, or a plain line        from zoom 8 (like main roads)
    minor    industrial, funicular, tram...       from zoom 11
    service  sidings, yards, spurs, crossovers    from zoom 14

Narrow-gauge and tourist lines and funiculars (`small`: which of them) are ranked by the
same rules, and switched on their own on the map: so no line of theirs gives way to a
railway beside it, nor the other way round (either may be hidden).

Each track of a double-track line is a line of its own: drawn side by side, their
white dashes fall out of step and the pair looks white. So up to zoom 14 a track
running close to one before it (a more important rank, or a longer line of the same)
is left out there: one line shows until they part. At zoom 15 every track shows.
Trams, metro and light rail (transit_lines.py's kinds) are one line at every zoom,
apart from the railways (a tram beside a railway stays); the map draws them so
zoomed out, LOOM's lanes from zoom 12 (loom_input.py, loom_tiles.py).
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any

import numpy as np
import osmium  # type: ignore[import-untyped]
import shapely

from .close_lines import one_line_where_close
from .transit_lines import is_transit
from .tiles import HALF, PIXELS, TileLayer, layer_tiles, map_units, tile_size

LAYER = "railways"
ZOOMS = range(6, 16)
KINDS = {"rail", "light_rail", "narrow_gauge", "subway", "tram", "funicular", "monorail", "preserved"}
RANKS = ("main", "branch", "minor", "service")  # the order lines give way in
FROM_ZOOM = {"main": 6, "branch": 8, "minor": 11, "service": 14}
# Close tracks drawn as one up to this zoom, closer than this many pixels.
ONE_LINE_UNTIL = 14
# Railways closer than this many pixels drawn as one: more than a line's drawn width
# with its outline (the widest, a main line: 4 + 2 × 1.5), so no two overlap and
# turn their dashes into a white band (a city's lines side by side, zoomed out).
RAIL_CLOSE_PIXELS = 8
# A small railway (a park's train), all its lines together, shorter than this many
# pixels isn't drawn at that zoom: a speck.
SMALL_LEAST_PIXELS = 15
# Trams' tracks closer than this many pixels (and TRACKS_APART_M) as one.
TRAM_CLOSE_PIXELS = 3
# Trams' and metros' tracks this far apart on the ground or closer are one line at
# every zoom (two tunnels side by side, tracks parting round a platform).
TRACKS_APART_M = 25
# Lines this close touch (simplified, their ends stay where they were).
TOUCHING_M = 1
# The tags kept as properties (what the map's styles and details read).
KEPT = ("name", "ref", "usage", "service")
# In use as an ordinary railway, though OpenStreetMap also calls the line preserved.
ORDINARY_USAGES = ("main", "branch", "industrial")


def small_railway(tags: dict[str, str]) -> str | None:
    """Which small railway a line is, None for an ordinary one: run for visitors
    (vintage trains, rail bikes), whatever its gauge; else a narrow-gauge line; else a
    funicular or a monorail."""
    preserved = tags.get("railway:preserved") == "yes" and tags.get("usage") not in ORDINARY_USAGES
    if tags.get("usage") == "tourism" or tags["railway"] == "preserved" or preserved:
        return "tourist"
    if tags["railway"] == "narrow_gauge":
        return "narrow_gauge"
    return "funicular" if tags["railway"] in ("funicular", "monorail") else None


def rank(tags: dict[str, str]) -> str:
    if tags.get("service"):
        return "service"
    if tags.get("highspeed") == "yes" or tags.get("usage") == "main":
        return "main"
    if tags.get("usage") == "branch" or small_railway(tags) == "tourist":
        return "branch"
    if tags.get("railway") in ("rail", "narrow_gauge") and not tags.get("usage"):
        return "branch"
    return "minor"


def mercator(lon_lat: np.ndarray) -> np.ndarray:
    """Degrees to web Mercator metres."""
    lon, lat = lon_lat[:, 0], np.clip(lon_lat[:, 1], -85.0511, 85.0511)
    x = lon * HALF / 180
    y = np.log(np.tan((90 + lat) * math.pi / 360)) * HALF / math.pi
    return np.column_stack([x, y])


class _Reader(osmium.SimpleHandler):
    def __init__(self) -> None:
        super().__init__()
        self.lines: list[shapely.Geometry] = []
        self.props: list[dict[str, Any]] = []

    def way(self, w) -> None:
        tags = {t.k: t.v for t in w.tags}
        if tags.get("railway") not in KINDS or len(w.nodes) < 2:
            return
        try:
            lon_lat = np.array([(n.lon, n.lat) for n in w.nodes])
        except osmium.InvalidLocationError:
            return  # a node outside the extract
        props: dict[str, Any] = {"kind": tags["railway"], "rank": rank(tags)}
        props |= {k: tags[k] for k in KEPT if tags.get(k)}
        if tags.get("tunnel") not in (None, "no"):
            props["tunnel"] = True
        small = small_railway(tags)
        if small and not is_transit(props):
            props["small"] = small
        self.lines.append(shapely.LineString(mercator(lon_lat)))
        self.props.append(props)


def read(path: Path) -> tuple[np.ndarray, list[dict[str, Any]]]:
    """The railway lines of a file (in metres), and their properties."""
    reader = _Reader()
    reader.apply_file(str(path), locations=True)
    return joined(reader.lines, reader.props)


def joined(lines: list[shapely.Geometry], props: list[dict[str, Any]]) -> tuple[np.ndarray, list]:
    """Lines with the same properties joined end to end: a railway is many short
    ways in OpenStreetMap, and fewer, longer lines make lighter tiles and let the
    longer of two close lines be kept."""
    groups: dict[tuple, list[shapely.Geometry]] = {}
    for line, p in zip(lines, props):
        groups.setdefault(tuple(sorted(p.items())), []).append(line)
    out_lines: list[shapely.Geometry] = []
    out_props: list[dict[str, Any]] = []
    for key, group in groups.items():
        merged = shapely.get_parts(shapely.line_merge(shapely.multilinestrings(group)))
        out_lines += list(merged)
        out_props += [dict(key)] * len(merged)
    return np.array(out_lines, dtype=object), out_props


def shown(lines: np.ndarray, props: list, z: int) -> tuple[np.ndarray, list]:
    """The lines shown at a zoom (their rank's first zoom), simplified to a pixel:
    railways' close tracks drawn as one up to ONE_LINE_UNTIL (the small ones' apart),
    trams' and metros' at every zoom."""
    pixel = tile_size(z) / PIXELS
    keep = [i for i, p in enumerate(props) if FROM_ZOOM[p["rank"]] <= z]
    simple = shapely.simplify(lines[keep], pixel)
    kept_props = [props[i] for i in keep]
    rail_close, tram_close = RAIL_CLOSE_PIXELS * pixel, TRAM_CLOSE_PIXELS * pixel
    sets = [
        railways_shown(*only(simple, kept_props, "ordinary"), z, rail_close),
        railways_shown(
            *long_enough(*only(simple, kept_props, "small"), SMALL_LEAST_PIXELS * pixel), z, rail_close
        ),
        transit_shown(*only(simple, kept_props, "transit"), z, tram_close),
    ]
    return np.concatenate([lines for lines, _ in sets]), [p for _, some in sets for p in some]


def entry_of(props: dict[str, Any]) -> str:
    """What switches a line on the map: trams, metro and light rail (transit), the
    small railways, the ordinary ones."""
    if is_transit(props):
        return "transit"
    return "small" if props.get("small") else "ordinary"


def only(lines: np.ndarray, props: list, entry: str) -> tuple[np.ndarray, list]:
    """The lines of one entry (entry_of)."""
    chosen = [i for i, p in enumerate(props) if entry_of(p) == entry]
    return lines[chosen], [props[i] for i in chosen]


def long_enough(lines: np.ndarray, props: list, least: float) -> tuple[np.ndarray, list]:
    """The lines of the networks (lines touching each other: a railway is several, a
    bridge of its own name...) at least this long together."""
    if not len(lines):
        return lines, props
    networks = shapely.get_parts(shapely.union_all(shapely.buffer(lines, TOUCHING_M)))
    which = shapely.STRtree(networks).nearest(lines)
    lengths = np.bincount(which, weights=shapely.length(lines))
    chosen = np.flatnonzero(lengths[which] >= least)
    return lines[chosen], [props[i] for i in chosen]


def railways_shown(lines: np.ndarray, props: list, z: int, close: float) -> tuple[np.ndarray, list]:
    """Close tracks drawn as one up to ONE_LINE_UNTIL; every track further in."""
    if z > ONE_LINE_UNTIL:
        return lines, props
    return one_line_for_close_tracks(lines, props, close)


def transit_shown(lines: np.ndarray, props: list, z: int, close: float) -> tuple[np.ndarray, list]:
    """Close tracks drawn as one at every zoom (closer than `close`, or than
    TRACKS_APART_M on the ground)."""
    if len(lines):
        _, south, _, north = shapely.total_bounds(lines)
        close = max(close, map_units(TRACKS_APART_M, (south + north) / 2))
    return one_line_for_close_tracks(lines, props, close)


def one_line_for_close_tracks(lines: np.ndarray, props: list, distance: float) -> tuple[np.ndarray, list]:
    """Close tracks drawn as one: the more important rank kept, then the longer line."""
    if not len(lines):
        return lines, props
    lengths = shapely.length(lines)
    priority = [(RANKS.index(p["rank"]), -length) for p, length in zip(props, lengths)]
    return one_line_where_close(lines, props, priority, distance)


def zoom_tiles(lines: np.ndarray, props: list, z: int) -> list[tuple[int, bytes]]:
    """A zoom's railway tiles (tile id, gzip)."""
    shown_lines, shown_props = shown(lines, props, z)
    return layer_tiles(TileLayer(LAYER, shown_lines, shown_props), z)


def source_of(background_map: Path) -> Path:
    """<area>.railways.osm.pbf beside <area>.pmtiles."""
    return background_map.with_name(f"{background_map.stem}.railways.osm.pbf")
