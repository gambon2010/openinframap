"""Fork: how clear a pass is over an area. Two measures, as neither can be trusted alone:
the mask Sentinel-2 comes with (it missed a whole sky of clouds, and takes haze for
clouds), and how much of the picture is white (snow and pale roofs are too). Pure."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

import numpy as np
import numpy.typing as npt

Clearness = Literal["clear", "partly", "cloudy"]

# The mask's classes: no data, then cloud shadow, clouds (likely, sure) and thin cirrus.
NO_DATA = 0
CLOUDY_CLASSES = (3, 8, 9, 10)
WHITE = 150  # of 255, in the darkest of the three colours

CLEAR_UNDER = 10  # per cent, by both measures
CLOUDY_FROM = 50  # per cent, by both measures
COVERED_FROM = 60  # per cent of the area: a pass can cut across it


@dataclass(frozen=True)
class Look:
    """What a pass shows of an area, each in per cent."""

    masked: int
    white: int
    covered: int

    @property
    def clearness(self) -> Clearness:
        """Partly: some clouds, or the two measures disagree: to look at."""
        if self.covered < COVERED_FROM or min(self.masked, self.white) >= CLOUDY_FROM:
            return "cloudy"
        if max(self.masked, self.white) < CLEAR_UNDER:
            return "clear"
        return "partly"


def look_at(mask: npt.NDArray[np.uint8], picture: npt.NDArray[np.uint8]) -> Look:
    """From the mask (rows, columns) and the picture (colours, rows, columns; 0: nothing)."""
    has_mask = mask != NO_DATA
    has_picture = picture.any(axis=0)
    return Look(
        masked=per_cent(np.isin(mask, CLOUDY_CLASSES), has_mask),
        white=per_cent(picture.min(axis=0) > WHITE, has_picture),
        covered=per_cent(has_picture, np.ones_like(has_picture)),
    )


def per_cent(which: npt.NDArray[np.bool_], among: npt.NDArray[np.bool_]) -> int:
    count = int(among.sum())
    return round(100 * int((which & among).sum()) / count) if count else 0
