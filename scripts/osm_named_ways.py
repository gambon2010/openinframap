"""Fork: osm_objects.py: the named streets, waterways, lakes, bridges, tunnels, peaks
and passes the search box finds (docs/plans/search-places-more.md), cut from the
extract with the other objects (one read) into osm_named_way, a piece each:
schema/fork/search-places.sql groups a street's or a river's pieces into one result.

A piece's kind: street (a named highway: roads, paths, tracks, squares mapped as
areas), railway (only a bridge or tunnel of one: "Viaduc de Garabit"), waterway (a
river, canal, stream, drain or ditch), water (a lake, pond or reservoir), bridge (a
bridge's outline, man_made=bridge), peak (a peak or volcano), pass (a saddle or a
mountain pass). A line on a bridge or in a tunnel says so (structure), with the
bridge's or tunnel's own name when it has one (bridge:name, tunnel:name).
"""

# Named highways that are streets, roads or paths a person would search for; not
# platforms, works, proposals, rest areas (points of interest) or corridors.
STREET_TYPES = {
    "motorway",
    "motorway_link",
    "trunk",
    "trunk_link",
    "primary",
    "primary_link",
    "secondary",
    "secondary_link",
    "tertiary",
    "tertiary_link",
    "unclassified",
    "residential",
    "living_street",
    "pedestrian",
    "service",
    "road",
    "busway",
    "track",
    "path",
    "footway",
    "cycleway",
    "bridleway",
    "steps",
    "via_ferrata",
}
WATERWAY_TYPES = {"river", "canal", "stream", "drain", "ditch"}
PEAK_TYPES = {"peak", "volcano"}
# What a line on one is ("bridge=viaduct", "tunnel=culvert": any value but "no").
STRUCTURES = ("bridge", "tunnel")
AREAS = ("Polygon", "MultiPolygon")
LINES = ("LineString", "MultiLineString")


def expressions() -> list[str]:
    """osmium's tags-filter expressions finding them among the named objects."""
    return [
        "w/highway",
        "w/railway",
        f"w/waterway={','.join(sorted(WATERWAY_TYPES))}",
        f"nwr/natural=water,saddle,{','.join(sorted(PEAK_TYPES))}",
        "n/mountain_pass=yes",
        "wr/man_made=bridge",
    ]


def named_way_kind(tags: dict[str, str], geometry_type: str) -> str | None:
    """What a named object is to the search (the module's kinds), None if nothing."""
    if not tags.get("name"):
        return None
    is_line = geometry_type in LINES
    is_point = geometry_type == "Point"
    is_area = geometry_type in AREAS
    if (is_line or is_area) and tags.get("highway") in STREET_TYPES:
        return "street"
    if is_line and tags.get("railway") and structure(tags):
        return "railway"
    if is_line and tags.get("waterway") in WATERWAY_TYPES:
        return "waterway"
    if is_area and tags.get("natural") == "water":
        return "water"
    if is_area and tags.get("man_made") == "bridge":
        return "bridge"
    if is_point and tags.get("natural") in PEAK_TYPES:
        return "peak"
    if is_point and (
        tags.get("natural") == "saddle" or tags.get("mountain_pass") == "yes"
    ):
        return "pass"
    return None


def structure(tags: dict[str, str]) -> str:
    """bridge or tunnel when a line is on or in one, else ""."""
    for key in STRUCTURES:
        if tags.get(key, "no") != "no":
            return key
    return ""


def named_way_row(
    osm_id: str, tags: dict[str, str], kind: str, shape: str
) -> list[str]:
    """A piece's row for load_named_ways: id, name, kind, its type (the highway,
    railway, waterway, natural or water value), what it's on (structure) and that
    structure's own name, altitude, shape (GeoJSON)."""
    on = structure(tags)
    return [
        osm_id,
        tags["name"],
        kind,
        piece_type(tags, kind),
        on,
        tags.get(f"{on}:name", "") if on else "",
        tags.get("ele", ""),
        shape,
    ]


def piece_type(tags: dict[str, str], kind: str) -> str:
    """The value saying what sort of its kind a piece is: a street's highway value
    (residential, path), a waterway's (river, stream), a water's (lake, reservoir),
    a peak's (peak, volcano)."""
    keys = {
        "street": "highway",
        "railway": "railway",
        "waterway": "waterway",
        "water": "water",
        "bridge": "bridge:structure",
        "peak": "natural",
        "pass": "natural",
    }
    return tags.get(keys[kind], "")


# How finely (map units, about 3.5 m in France) a piece's shape is kept: the search
# only groups pieces (within 100 m) and fits their extent; whole, France's took 1.2 GB,
# simplified half that.
PIECE_DETAIL = 5

# A piece's table, emptied and filled in load_objects's transaction (a tiny lake kept,
# not simplified away: ST_Simplify's preserveCollapsed).
LOAD_NAMED_WAYS = f"""
    INSERT INTO osm_named_way (osm_id, name, kind, type, structure, structure_name, ele, geometry)
    SELECT DISTINCT ON (osm_id) osm_id, name, kind, NULLIF(type, ''), NULLIF(structure, ''),
           NULLIF(structure_name, ''), NULLIF(ele, ''), ST_Simplify(g, {PIECE_DETAIL}, true)
      FROM (SELECT w.*, ST_Transform(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(shape), 4326)), 3857) AS g
              FROM named_way_in w) AS w
     WHERE NOT ST_IsEmpty(g)
     ORDER BY osm_id, ST_Dimension(g) DESC
"""
