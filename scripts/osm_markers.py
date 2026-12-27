"""Fork: osm_objects.py: what the search finds by a number on a road or a railway
(docs/plans/archive/search-codes-addresses.md, part A), cut from the extract with the other
objects (one read), named or not: road distance markers ("D 422, PR 12"), railway
kilometre points ("PK 412.3"), level crossings ("PN 12") and motorway exits ("A 35,
exit 4"), into osm_numbered_point; and the numbered main roads and the railways, into
osm_ref_way, for the points that don't say which road or line they're on
(schema/fork/search-markers.sql finds the nearest) and for a click on one, which
selects all of it (web-backend background/whole.py).
"""

import re

# A marker's kind, by its tag; a line's, by its tag.
ROAD_MARKER, RAIL_MARKER = "road_marker", "rail_marker"
LEVEL_CROSSING, MOTORWAY_EXIT = "level_crossing", "motorway_exit"
ROAD, RAILWAY = "road", "railway"
# Roads numbered by the State and the départements: those markers and exits are on, and
# a click selects whole by their number (web-backend background/whole.py).
NUMBERED_ROADS = ("motorway", "trunk", "primary", "secondary", "tertiary")
AREAS_AND_LINES = ("LineString", "MultiLineString")

# A road's number as written ("D 422", "D422", "A 35", "N 4", "RN 4", "M 35", "D 906b"),
# its letters and digits apart.
ROAD_NUMBER = re.compile(
    r"^\s*(R?[ADNMCE]|RD|RN)\s*(\d+\s*[A-Za-z]?\d*)\s*$", re.IGNORECASE
)
# A marker's reference holding its road and point ("D933PR6U": D 933, PR 6), and a
# national reference ("93PR4G": département 93, PR 4).
REF_WITH_POINT = re.compile(r"^\s*([A-Z]+\s*\d+[A-Z]?)\s*PR\s*(\d+)", re.IGNORECASE)
NATIONAL_REF = re.compile(r"^\d+[AB]?PR(\d+)", re.IGNORECASE)


def expressions() -> list[str]:
    """osmium's tags-filter expressions finding them (most have no name)."""
    return [
        "n/highway=milestone,motorway_junction",
        "n/railway=milestone,level_crossing,crossing",
        f"w/highway={','.join(NUMBERED_ROADS)}",
        "w/railway=rail",
    ]


def marker_kind(tags: dict[str, str], geometry_type: str) -> str | None:
    """What a point or line is to the search (the module's kinds), None if nothing."""
    if geometry_type == "Point":
        return point_kind(tags)
    if geometry_type in AREAS_AND_LINES:
        return line_kind(tags)
    return None


def point_kind(tags: dict[str, str]) -> str | None:
    highway, railway = tags.get("highway"), tags.get("railway")
    if highway == "milestone" and road_point(tags):
        return ROAD_MARKER
    if highway == "motorway_junction" and (tags.get("ref") or tags.get("name")):
        return MOTORWAY_EXIT
    if railway == "milestone" and rail_position(tags):
        return RAIL_MARKER
    if railway in ("level_crossing", "crossing"):
        return LEVEL_CROSSING
    return None


def line_kind(tags: dict[str, str]) -> str | None:
    if tags.get("highway") in NUMBERED_ROADS and way_road_number(tags):
        return ROAD
    if tags.get("railway") == "rail":
        return RAILWAY
    return None


def marker_row(osm_id: str, tags: dict[str, str], kind: str, shape: str) -> list[str]:
    """A row for load_markers: id, kind, its road or line (a road's number, a line's
    SNCF code), its number on it (PR, PK, PN, exit), name, shape (GeoJSON)."""
    on, number = road_or_line_and_number(tags, kind)
    return [osm_id, kind, on, number, tags.get("name", ""), shape]


def road_or_line_and_number(tags: dict[str, str], kind: str) -> tuple[str, str]:
    if kind == ROAD_MARKER:
        return marker_road(tags), road_point(tags)
    if kind == MOTORWAY_EXIT:
        return "", tags.get("ref", "")
    if kind == RAIL_MARKER:
        return "", rail_position(tags)
    if kind == LEVEL_CROSSING:
        return "", tags.get("ref", "")
    if kind == ROAD:
        return way_road_number(tags), ""
    return line_code(tags), ""


def line_code(tags: dict[str, str]) -> str:
    """A railway's SNCF line code ("142000"): the first part of its reference, which
    goes on with the track and its kilometres ("142000,1,V1,0.000,8.047")."""
    return tags.get("ref:FR:SNCF_Reseau", "").split(",")[0].strip()


def marker_road(tags: dict[str, str]) -> str:
    """The road a distance marker says it's on ("D 422"), else "" (found nearest)."""
    for key in ("ref:highway", "carriageway_ref", "ref"):
        number = road_number(tags.get(key, ""))
        if number:
            return number
    in_ref = REF_WITH_POINT.match(tags.get("ref", ""))
    return road_number(in_ref[1]) if in_ref else ""


def road_point(tags: dict[str, str]) -> str:
    """A distance marker's PR ("12"): its distance, else the one in its references."""
    distance = tags.get("distance", "").strip()
    if distance:
        return distance
    in_ref = REF_WITH_POINT.match(tags.get("ref", ""))
    if in_ref:
        return in_ref[2]
    national = NATIONAL_REF.match(tags.get("nat_ref", ""))
    return national[1] if national else ""


def rail_position(tags: dict[str, str]) -> str:
    """A railway marker's kilometre point ("412.3"), as written."""
    return tags.get("railway:position") or tags.get("railway:position:exact", "")


def way_road_number(tags: dict[str, str]) -> str:
    """A road's first number ("A35;E 25": "A 35"), else ""."""
    return road_number(tags.get("ref", "").split(";")[0])


def road_number(text: str) -> str:
    """A road's number written one way ("D 422", "A 35", "D 906B"), else ""."""
    found = ROAD_NUMBER.match(text)
    if not found:
        return ""
    letters = found[1].upper().removeprefix("R") or found[1].upper()
    return f"{letters} {found[2].replace(' ', '').upper()}"


# How finely (map units, about 3.5 m in France) a line is kept: only the nearest is
# looked for.
LINE_DETAIL = 5

# The points and the lines, emptied and filled in load_objects's transaction (a short
# line kept, not simplified away: ST_Simplify's preserveCollapsed).
LOAD_MARKERS = """
    INSERT INTO osm_numbered_point (osm_id, kind, road, number, name, geometry)
    SELECT DISTINCT ON (osm_id) osm_id, kind, NULLIF(road, ''), NULLIF(number, ''), NULLIF(name, ''),
           ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(shape), 4326), 3857)
      FROM marker_in WHERE kind NOT IN ('road', 'railway')
"""
LOAD_REF_WAYS = f"""
    INSERT INTO osm_ref_way (osm_id, kind, ref, name, geometry)
    SELECT DISTINCT ON (osm_id) osm_id, kind, NULLIF(road, ''), NULLIF(name, ''),
           ST_Simplify(ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(shape), 4326), 3857), {LINE_DETAIL}, true)
      FROM marker_in WHERE kind IN ('road', 'railway')
"""
