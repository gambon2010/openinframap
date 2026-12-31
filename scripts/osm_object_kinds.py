"""Fork: what makes an OpenStreetMap object a critical site or a place (osm_objects.py:
osm_object's "site" and "place"), the rules imposm/sites.py and places.py held
before osm_object replaced their tables.

Sites: health and emergency services, government offices, places of worship, fuel,
transport hubs, military sites, food supply, dams and landfills, as points and
areas; schema/fork/sites.sql sorts them into categories and kinds (a storage tank
only counts if it holds fuel) and decides how important each is. An object several
keys match is the site of the first in this order (the key imposm kept: site-kinds.sql
reads it).

Places: countries down to hamlets and neighbourhoods, for the search box (offline:
upstream searched them online with OpenCage).
"""

# Key: its values (None: any value), in the order a site's key is chosen.
SITES: dict[str, list[str] | None] = {
    # health and emergency
    "amenity": [
        "hospital",
        "clinic",
        "pharmacy",
        "nursing_home",
        # Of all sorts: site-kinds.sql keeps nursing homes and shelters.
        "social_facility",
        "fire_station",
        "police",
        # government and public services
        "townhall",
        "courthouse",
        "prison",
        "embassy",
        "university",
        # religion
        "place_of_worship",
        # fuel
        "fuel",
    ],
    "healthcare": [
        "hospital",
        "clinic",
        "centre",
        "pharmacy",
        "laboratory",
        "dialysis",
        "blood_donation",
    ],
    "social_facility": ["nursing_home", "group_home", "shelter"],
    "emergency": ["ambulance_station", "siren"],
    "office": ["government", "diplomatic"],
    # fuel
    "industrial": ["port", "slaughterhouse", "distributor"],
    "man_made": ["storage_tank", "silo", "monitoring_station"],
    "shop": ["wholesale", "supermarket", "convenience"],
    # transport
    "aeroway": ["aerodrome"],
    "harbour": ["yes"],
    "barrier": ["border_control"],
    "railway": ["yard"],
    # military (in use, and disused fortifications: bunkers, trenches...)
    "landuse": ["military", "port", "landfill"],
    "military": None,
    # water and waste
    "waterway": ["dam"],
}

# Settlements and islands are also mapped as areas (often without a point): both
# kept; the search uses a point inside the area (schema/fork/places.sql).
AREA_PLACES = [
    "city",
    "town",
    "village",
    "hamlet",
    "borough",
    "suburb",
    "quarter",
    "neighbourhood",
    "island",
    "islet",
]
# Big administrative places: points only. Their areas are huge outlines that would
# bloat the cut for nothing, as the search only needs one point per place.
POINT_ONLY_PLACES = [
    "country",
    "state",
    "province",
    "region",
    "county",
    "municipality",
    "archipelago",
    # The countryside's names a person gives (spec 10.113, part D): a lieu-dit, a lone
    # house, a farm; points (their areas, where drawn, add nothing to find them).
    "locality",
    "isolated_dwelling",
    "farm",
]
