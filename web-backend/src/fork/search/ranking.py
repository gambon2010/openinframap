"""Fork: the search box (search/__init__.py): the order of results of every kind together."""

# Place types (fork: scripts/osm_object_kinds.py), most important first. Countries down to
# towns rank above infrastructure with an equally good name match; smaller
# places below it.
PLACE_ORDER = [
    "country",
    "state",
    "province",
    "region",
    "county",
    "city",
    "municipality",
    "town",
    "archipelago",
    "island",
    "borough",
    "suburb",
    "village",
    "quarter",
    "islet",
    "hamlet",
    "neighbourhood",
    "locality",
    "farm",
    "isolated_dwelling",
]


MAJOR_PLACES = set(PLACE_ORDER[: PLACE_ORDER.index("island") + 1])


# Found by a code or a number (search/communes.py, addresses.py, sheets.py,
# markers.py, ids.py, units.py): ranked with the big places.
CODE_KINDS = {
    "commune",
    "postcode",
    "address",
    "map_sheet",
    "road_marker",
    "motorway_exit",
    "rail_marker",
    "level_crossing",
    "osm_id",
    "military_unit",
}
# Streets, streams, bridges, tunnels, passes, natural features and neighbourhoods (search/streets.py,
# communes.py): ranked with the small places; rivers, canals and lakes with the big
# ones (the Rhine before a building called "Rhin"), the largest first, and peaks (Mont
# Blanc before a substation called "Mont Blanc"), the highest first.
SMALL_PLACE_KINDS = {
    "street",
    "waterway",
    "water",
    "bridge",
    "tunnel",
    "peak",
    "pass",
    "neighbourhood",
    "nature",
}
MAJOR_WATERS = {"river", "canal", "lake", "reservoir"}


def result_tier(row: dict) -> int:
    """0 = big places and elected officials, 1 = infrastructure, 2 = small places, 3 =
    points of interest and open companies (and their officers), 4 = closed companies
    (for equally good matches: the app is about infrastructure, and a million shops and
    restaurants would drown it; "maire de molsheim" asks for one person)."""
    kind = row.get("kind")
    if kind == "elected":
        return 0
    if kind == "poi":
        return 3
    if kind in ("company", "officer"):
        return 4 if row["company"]["closed"] else 3
    if kind in CODE_KINDS or kind == "peak" or is_major_water(row):
        return 0
    if kind in SMALL_PLACE_KINDS:
        return 2
    if row["type"] != "place":
        return 1
    return 0 if row["place_type"] in MAJOR_PLACES else 2


def is_major_water(row: dict) -> bool:
    """A river, a canal or a lake (a stream, a ditch are small)."""
    return row.get("kind") in ("waterway", "water") and (
        row.get("subtype") in MAJOR_WATERS or row["kind"] == "water"
    )


def sort_key(row: dict) -> int:
    if row["type"] == "substation" and row["voltage"]:
        return row["voltage"] // 1000

    if row["type"] == "plant" and row["output"]:
        return row["output"] // 1000000

    if row["type"] == "place" and row["population"]:
        return row["population"]

    if row.get("landmark_size"):
        return row["landmark_size"]

    return 0
