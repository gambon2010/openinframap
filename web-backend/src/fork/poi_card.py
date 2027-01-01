"""Fork: what a point of interest's card shows (the frontend's ui/place-card.tsx), from
search_poi (schema/fork/poi.sql): for the search's results (search/pois.py) and a
building's "What's inside" (indoor/)."""

from collections.abc import Mapping

CARD_COLUMNS = (
    "building",
    "floor",
    "address",
    "opening_hours",
    "hours_checked",
    "department",
    "phone",
    "website",
    "cuisine",
    "takeaway",
    "delivery",
    "outdoor_seating",
    "wheelchair",
    "internet_access",
    "cash",
    "cards",
)


def poi_card(row: Mapping) -> dict[str, str]:
    """Those given; the others left out."""
    return {column: row[column] for column in CARD_COLUMNS if row[column]}
