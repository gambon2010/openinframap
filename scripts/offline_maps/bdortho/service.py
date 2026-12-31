"""IGN's aerial photos: which edition of a département's photos to take
(ign_downloads.py: IGN's download service)."""

from __future__ import annotations

import re

from ..ign_downloads import editions, first_served

DATASET = "BDORTHO"
# The colour photos, 20 cm, JPEG 2000, Lambert 93: BDORTHO_2-0_RVB-0M20_JP2-E080_
# LAMB93_D067_2024-01-01 (version, département, edition).
EDITION = re.compile(
    r"^BDORTHO_(\d+)-(\d+)_RVB-0M20_JP2-E080_LAMB93_D(\w{3})_(\d{4}-\d{2}-\d{2})$"
)


def edition_date(resource: str) -> str:
    """An edition's date ("2024-01-01") from its resource name (IGN's listing, as
    EDITION reads it)."""
    found = EDITION.match(resource)
    if not found:
        raise ValueError(f"Not one of IGN's BD ORTHO editions: {resource}")
    return found.group(4)


def latest_edition(code: str) -> str:
    """The newest colour 20 cm edition of a département whose archive IGN serves (its
    resource name)."""
    listed = editions(DATASET, EDITION, code)
    if not listed:
        raise RuntimeError(f"IGN has no 20 cm colour photos of département {code}.")
    served = first_served(listed)
    if served is None:
        raise RuntimeError(f"IGN lists photos of département {code} but serves none.")
    return served
