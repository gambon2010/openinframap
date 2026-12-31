#!/usr/bin/env python3
"""
Make the critical-site icons (web/src/icons/site_*.svg): a Maki glyph in a white
circle ringed in its category's colour, and a plain disc per category for groups; and the
depots' (depot_*.svg), alike, a colour per use. Maki is Mapbox's map icon set, CC0.

    npm pack @mapbox/maki@8.2.0 && tar xzf mapbox-maki-8.2.0.tgz
    python3 scripts/make_site_icons.py package/icons

Kinds and categories are those of schema/fork/site-kinds.sql (and oil_facility, Oil & Natural Gas's); the colours must match
web/src/fork/modules/sites/kinds.ts. The depots' uses are those of schema/fork/depot-uses.sql.
"""

import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
OUT = REPO_ROOT / "web" / "src" / "icons"

COLOURS = {
    "health": "#D32F2F",
    "government": "#A67C00",
    "police": "#1A237E",
    "religion": "#6A1B9A",
    "fuel": "#E65100",
    "transport": "#455A64",
    "military": "#2E7D32",
    # A group of kinds' colour within its category, grouped apart (grey among the
    # military: modules/sites/style.ts GROUP_COLOURS, site-points.sql's site_group).
    "military_disused": "#8D8D8D",
    "food": "#795548",
    "water_waste": "#00838F",
    # Those the infrastructure layers draw (kinds.ts LAYER_IDS).
    "oil_gas": "#E65100",
    "water": "#00838F",
    # The shelters' groups, and a sign's ring by type (modules/sites/shelters.ts).
    "shelter": "#5C6BC0",
    "shelter_children": "#FB8C00",
    "shelter_residence": "#6D4C41",
    "shelter_homeless": "#3949AB",
    "shelter_asylum": "#00897B",
    "shelter_women": "#AB47BC",
}

# The categories drawn as groups: a shelter's type is only a ring's colour.
GROUPED = {name: c for name, c in COLOURS.items() if not name.startswith("shelter_")}

# kind -> (category, Maki icon, or None for a glyph drawn here)
KINDS = {
    "hospital": ("health", "hospital"),
    "clinic": ("health", "doctor"),
    "pharmacy": ("health", "pharmacy"),
    "health_centre": ("health", None),  # a house with a cross, drawn here
    "nursing_home": ("health", None),  # a house with a heart, drawn here
    "laboratory": ("health", None),  # a test tube, drawn here
    "dialysis": ("health", None),  # two drops, drawn here
    "blood_donation": ("health", "blood-bank"),
    "fire_station": ("health", "fire-station"),
    "ambulance": ("health", "emergency-phone"),
    "siren": ("health", "caution"),
    "gendarmerie": ("police", None),  # a flaming grenade, drawn here
    "police_national": ("police", "police"),
    "police_municipal": ("police", "town"),
    "police": ("police", None),  # a plain shield, drawn here
    "townhall": ("government", "town-hall"),
    "tax": ("government", "bank"),
    "prefecture": ("government", None),  # a building flying a flag, drawn here
    "social": ("government", "heart"),
    "employment": ("government", "suitcase"),
    "customs": ("police", "toll"),
    "national": ("government", "landmark"),
    "government": ("government", "building"),
    "courthouse": ("government", None),  # scales, drawn here
    "prison": ("government", "prison"),
    "embassy": ("government", "embassy"),
    "university": ("government", "college"),
    "christian": ("religion", "religious-christian"),
    "muslim": ("religion", "religious-muslim"),
    "jewish": ("religion", "religious-jewish"),
    "buddhist": ("religion", "religious-buddhist"),
    "worship": ("religion", "place-of-worship"),  # also Hindu and Sikh (no Maki icon)
    "fuel": ("fuel", "fuel"),
    "storage_tank": ("oil_gas", None),  # a tank, drawn here
    "tank_unknown": ("oil_gas", None),  # the same, hollow
    # Not a site kind: Oil & Natural Gas's facilities (modules/sites/petroleum.ts).
    "oil_facility": ("fuel", "industry"),
    "airport": ("transport", "airport"),
    "airport_disused": ("military_disused", "airport"),  # closed: the disused grey
    "port": ("transport", "harbor"),
    "border": ("police", "roadblock"),
    "rail_yard": ("transport", "rail"),
    "military_area": ("military", "fence"),
    "military_airfield": ("military", "airfield"),
    "military_naval_base": ("military", None),  # an anchor, drawn here
    "military_base": ("military", "star"),
    "military_school": ("military", "school"),
    "military_office": ("military", "lift-gate"),
    "military_depot": ("military", None),  # cartridges, drawn here
    "military_range": ("military", None),  # a pistol, drawn here
    "military_fort": ("military", "castle"),  # in use: green; disused, the same grey
    "military_radio": ("military", "communications-tower"),
    "military_research": ("military", None),  # a flask, drawn here
    "military_airfield_disused": ("military_disused", "airfield"),
    "military_disused": ("military_disused", "castle"),
    "silo": ("food", "farm"),
    "slaughterhouse": ("food", "slaughterhouse"),
    "distribution": ("food", "warehouse"),
    "wholesale": ("food", "grocery"),
    "supermarket": ("food", "commercial"),
    "convenience": ("food", "convenience"),
    "dam": ("water", "dam"),
    "landfill": ("water_waste", "waste-basket"),
    "weather": ("water_waste", "observation-tower"),
    "shelter_children": ("shelter_children", "lodging"),
    "shelter_residence": ("shelter_residence", "lodging"),
    "shelter_homeless": ("shelter_homeless", "lodging"),
    "shelter_asylum": ("shelter_asylum", "lodging"),
    "shelter_women": ("shelter_women", "lodging"),
}

# A depot's use -> (colour, Maki icon, or None for a glyph drawn here).
DEPOT_USES = {
    "food": ("#8D4E2A", "grocery"),
    "food_cold": ("#0288D1", None),  # a snowflake
    "drinks": ("#8E24AA", "alcohol-shop"),
    "supermarket": ("#C77700", "commercial"),
    "farming": ("#558B2F", "farm"),
    "medical": ("#D32F2F", "pharmacy"),
    "dangerous": ("#E64A19", "danger"),
    "vehicles": ("#37474F", "car"),
    "technology": ("#3949AB", "mobile-phone"),
    "building": ("#6D4C41", "hardware"),
    "home": ("#00897B", "furniture"),
    "clothes": ("#D81B60", "clothing-store"),
    "paper": ("#8A7A3C", None),  # a sheet with a corner folded
    "parcels": ("#AF8F00", "post"),
    "factory": ("#7E57C2", "industry"),
    "general": ("#546E7A", "warehouse"),
    "unknown": ("#9E9E9E", None),  # a question mark
}

# Glyphs Maki doesn't have, on its 15x15 grid.
OWN = {
    "food_cold": '<path d="M7.5 0.8v13.4M1.7 4.15l11.6 6.7M13.3 4.15 1.7 10.85'
    "M5.7 1.6l1.8 1.8 1.8-1.8M5.7 13.4l1.8-1.8 1.8 1.8M1.5 6.6l2.5-.7-.7-2.5"
    'M13.5 8.4l-2.5.7.7 2.5M1.5 8.4l2.5.7-.7 2.5M13.5 6.6l-2.5-.7.7-2.5" '
    'fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>',
    "paper": '<path d="M3 1h6l3.5 3.5V14H3z"/><path d="M9 1v3.5h3.5M5 7h5.5M5 9.3h5.5M5 11.6h3.5" '
    'fill="none" stroke="#fff" stroke-width="0.9"/>',
    "unknown": '<path d="M4.4 4.9c0-1.8 1.3-3.1 3.2-3.1s3.1 1.2 3.1 2.8c0 2.3-3 2.4-3 5" '
    'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'
    '<circle cx="7.7" cy="12.6" r="1.2"/>',
    # The state's office: a pillared building, a flag above it.
    "prefecture": '<path d="M2 14h11v-1H2zM3 12.5h9V7H3zM2.5 6.5h10L7.5 4.2z"/>'
    '<path d="M4.3 8h1.2v3.7H4.3zM6.9 8h1.2v3.7H6.9zM9.5 8h1.2v3.7H9.5z" fill="#fff"/>'
    '<path d="M7.2 0.6h0.6v3.7h-0.6z"/><path d="M7.8 0.8h3.4v1.8H7.8z"/>',
    # Police, the force not given: a plain badge.
    "police": '<path d="M7.5 0.8 13.2 3v4.4c0 3.5-2.5 5.8-5.7 6.9-3.2-1.1-5.7-3.4-5.7-6.9V3z"/>'
    '<path d="M7.5 3.3l1 2 2.2 0.3-1.6 1.6 0.4 2.2-2-1-2 1 0.4-2.2-1.6-1.6 2.2-0.3z" fill="#fff"/>',
    # Ammunition: three cartridges, a pointed tip on each, standing on a rim.
    "military_depot": '<path d="M1.6 7c0-2.6 1.4-5 1.4-5s1.4 2.4 1.4 5v5.4H1.6z'
    'M6.1 7c0-2.6 1.4-5 1.4-5s1.4 2.4 1.4 5v5.4H6.1zM10.6 7c0-2.6 1.4-5 1.4-5s1.4 2.4 1.4 5v5.4h-2.8z"/>'
    '<path d="M1.2 13h3.6v1.2H1.2zM5.7 13h3.6v1.2H5.7zM10.2 13h3.6v1.2h-3.6z"/>'
    '<path d="M1.6 7.2h2.8M6.1 7.2h2.8M10.6 7.2h2.8" fill="none" stroke="#fff" stroke-width="0.6"/>',
    # The gendarmerie's badge: a grenade with its flame.
    "gendarmerie": '<path d="M7.5 0.4c1.6 0.9 1.9 2.1 1.2 3 1.2-0.2 1.9-1 2-2.1 1 1.2 0.8 2.6-0.4 3.4H4.7c-1.2-0.8-1.4-2.2'
    '-0.4-3.4 0.1 1.1 0.8 1.9 2 2.1-0.7-0.9-0.4-2.1 1.2-3z"/><path d="M6 5.3h3v1.2H6z"/><circle cx="7.5" cy="10.4" r="4.2"/>',
    # Research: a laboratory flask.
    "military_research": '<path d="M5 1h5v1.2H9.2v3.6l4.2 6.9c.5.8-.1 1.8-1 1.8H2.6c-.9 0-1.5-1-1-1.8l4.2-6.9V2.2H5z"/>'
    '<path d="M3.6 10.5h7.8" fill="none" stroke="#fff" stroke-width="1"/>',
    # Scales: a post on a base, a beam, a pan hanging at each end.
    "courthouse": '<path d="M7 2h1v10.5H7z M4 12.5h7V14H4z M1.5 3h12v1h-12z"/>'
    '<path d="M2 4 0.5 8.5M2 4l1.5 4.5M13 4l-1.5 4.5M13 4l1.5 4.5" fill="none" stroke="currentColor" stroke-width="0.8"/>'
    '<path d="M0 8.5h4a2 1.6 0 0 1-4 0z M11 8.5h4a2 1.6 0 0 1-4 0z"/>',
    # The Navy: an anchor (Maki's harbour is Transport's port).
    "military_naval_base": '<circle cx="7.5" cy="2.2" r="1.4" fill="none" stroke="currentColor" stroke-width="1.1"/>'
    '<path d="M7 3.6h1v9.6H7zM4.5 5.2h6v1.1h-6z"/>'
    '<path d="M2.2 9.6c0.3 2.5 2.6 4 5.3 4s5-1.5 5.3-4" fill="none" stroke="currentColor" stroke-width="1.2"/>'
    '<path d="M0.9 10.6 2.1 8.3l1.4 2.1zM14.1 10.6 12.9 8.3l-1.4 2.1z"/>',
    # Ranges and training grounds: a pistol (slide, sights, slanted grip, trigger guard).
    "military_range": '<path d="M1 3.4h13v3H1z"/><path d="M12.8 2.5h1v1h-1z"/>'
    '<path d="M3.2 6.3h4.6l-1.2 7.3H2.1z"/>'
    '<path d="M7.7 6.4h3.2v0.6c0 1.9-1.3 3.1-3.1 3.1" fill="none" stroke="currentColor" stroke-width="0.9"/>'
    '<path d="M8.6 6.5v1.9" fill="none" stroke="currentColor" stroke-width="0.7"/>'
    '<path d="M2.4 4.9h9.6" fill="none" stroke="#fff" stroke-width="0.5"/>',
    "storage_tank": '<path d="M2.5 3.5c0-1.1 2.2-2 5-2s5 0.9 5 2v8c0 1.1-2.2 2-5 2s-5-0.9-5-2z"/>'
    '<path d="M2.5 3.5c0 1.1 2.2 2 5 2s5-0.9 5-2M2.5 8c0 1.1 2.2 2 5 2s5-0.9 5-2" fill="none" stroke="#fff" stroke-width="1"/>',
    "health_centre": '<path d="M7.5 0.8 0.8 6.8h1.7V14h10V6.8h1.7z"/>'
    '<path d="M6.6 6.2h1.8v2h2V10h-2v2H6.6v-2h-2V8.2h2z" fill="#fff"/>',
    "nursing_home": '<path d="M7.5 0.8 0.8 6.8h1.7V14h10V6.8h1.7z"/>'
    '<path d="M7.5 12 4.7 9.1c-1.4-1.6 0.9-3.7 2.8-1.7 1.9-2 4.2 0.1 2.8 1.7z" fill="#fff"/>',
    "laboratory": '<path d="M4.6 1h5.8v1.4H9.9v9.1a2.4 2.4 0 0 1-4.8 0V2.4h-0.5z"/>'
    '<path d="M6.3 2.6h2.4v4H6.3z" fill="#fff"/>',
    "dialysis": '<path d="M5 0.8c2.2 3 3.6 5 3.6 6.9a3.6 3.6 0 0 1-7.2 0C1.4 5.8 2.8 3.8 5 0.8z"/>'
    '<path d="M10.9 6.6c1.7 2.3 2.7 3.7 2.7 5a2.7 2.7 0 0 1-5.4 0c0-1.3 1-2.7 2.7-5z"/>',
    # What it holds isn't said: hollow.
    "tank_unknown": '<path d="M2.5 3.5c0-1.1 2.2-2 5-2s5 0.9 5 2v8c0 1.1-2.2 2-5 2s-5-0.9-5-2z'
    'M2.5 3.5c0 1.1 2.2 2 5 2s5-0.9 5-2" fill="none" stroke="currentColor" stroke-width="1.1"/>',
}


def glyph(maki: Path, name: str) -> str:
    """The inside of a Maki SVG (its paths), without the <svg> wrapper."""
    svg = (maki / f"{name}.svg").read_text()
    found = re.search(r"<svg[^>]*>(.*)</svg>", svg, re.DOTALL)
    if not found:
        raise ValueError(f"{name}.svg: no <svg> element")
    return re.sub(r"\s+id=\"[^\"]*\"", "", found.group(1)).strip()


def ringed(maki: Path, what: str, own: str, colour: str, icon: str | None) -> str:
    """The icon of something: a Maki glyph (or the one drawn here, OWN) in a ring."""
    inner = OWN[own] if icon is None else glyph(maki, icon)
    return f"""<?xml version="1.0" encoding="utf-8"?>
<!-- Fork: {what}. Generated by scripts/make_site_icons.py;
     glyph: {"drawn here" if icon is None else f"Maki {icon} (CC0)"}. -->
<svg xmlns="http://www.w3.org/2000/svg" width="30px" height="30px" viewBox="0 0 30 30">
  <circle cx="15" cy="15" r="13.5" fill="#fff" stroke="{colour}" stroke-width="2.2"/>
  <g transform="translate(7.5 7.5)" fill="{colour}" color="{colour}">{inner}</g>
</svg>
"""


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    maki = Path(sys.argv[1])
    for kind, (category, icon) in KINDS.items():
        what = f'critical site "{kind}" ({category})'
        svg = ringed(maki, what, kind, COLOURS[category], icon)
        (OUT / f"site_{kind}.svg").write_text(svg)
    for use, (colour, icon) in DEPOT_USES.items():
        svg = ringed(maki, f'depot used for "{use}"', use, colour, icon)
        (OUT / f"depot_{use}.svg").write_text(svg)
    # A group of nearby sites (modules/sites/style.ts writes the count on it): a disc in
    # the category's colour (or its kind's: disused military).
    for category, colour in GROUPED.items():
        svg = f"""<?xml version="1.0" encoding="utf-8"?>
<!-- Fork: a group of critical sites ({category}). Generated by scripts/make_site_icons.py. -->
<svg xmlns="http://www.w3.org/2000/svg" width="30px" height="30px" viewBox="0 0 30 30">
  <circle cx="15" cy="15" r="13.5" fill="{colour}" stroke="#fff" stroke-width="2.2"/>
</svg>
"""
        (OUT / f"site_group_{category}.svg").write_text(svg)
    print(
        f"{len(KINDS)} icons, {len(GROUPED)} group icons, {len(DEPOT_USES)} depot icons in {OUT}"
    )


if __name__ == "__main__":
    main()
