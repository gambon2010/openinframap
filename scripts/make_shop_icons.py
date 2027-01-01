#!/usr/bin/env python3
"""
Make the shops' and services' signs (web/src/icons/shop_*.svg), in the style of the
critical sites' (make_site_icons.py): a colour per family, a Maki glyph per trade, and one
per family for the trades without a glyph of their own. Maki is Mapbox's map icon set, CC0.

    npm pack @mapbox/maki@8.2.0 && tar xzf mapbox-maki-8.2.0.tgz
    python3 scripts/make_shop_icons.py package/icons

The families are those of schema/fork/poi-families.sql; which trade has which sign is in
web/src/fork/modules/shops/shops.constants.ts (a test checks each sign is here).
"""

import sys
from pathlib import Path

from make_site_icons import OUT, ringed

# A family -> (colour, the Maki glyph of its trades without one, the others').
FAMILIES = {
    "food": ("#2B8A3E", "grocery", ["bakery", "slaughterhouse", "alcohol-shop", "confectionery", "farm"]),
    "eat": ("#D9480F", "restaurant", ["fast-food", "cafe", "bar", "beer", "ice-cream", "nightclub"]),
    "shop": (
        "#1971C2",
        "shop",
        [
            "clothing-store", "shoe", "jewelry-store", "hardware", "furniture", "mobile-phone", "florist",
            "garden-centre", "gift", "optician", "car", "bicycle", "library", "watch",
        ],
    ),
    "service": (
        "#5F3DC4",
        "suitcase",
        [
            "bank", "post", "hairdresser", "doctor", "dentist", "veterinary", "car-repair", "car-rental",
            "bicycle-share", "laundry", "toilet", "home",
        ],
    ),
    "stay": ("#0B7285", "lodging", ["campsite"]),
    "leisure": (
        "#C2255C",
        "theatre",
        [
            "cinema", "museum", "library", "art-gallery", "fitness-centre", "swimming", "zoo", "golf", "stadium",
            "horse-riding", "bowling-alley", "casino", "amusement-park",
        ],
    ),
}  # fmt: skip


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    maki = Path(sys.argv[1])
    for family, (colour, usual, glyphs) in FAMILIES.items():
        for icon in [usual, *glyphs]:
            name = (
                f"shop_{family}"
                if icon == usual
                else f"shop_{family}_{icon.replace('-', '_')}"
            )
            svg = ringed(maki, f'shops and services "{family}"', family, colour, icon)
            svg = svg.replace("make_site_icons.py", Path(__file__).name)
            (OUT / f"{name}.svg").write_text(svg)
    print(f"{len(list(OUT.glob('shop_*.svg')))} signs in {OUT}")


if __name__ == "__main__":
    main()
