"""Fork: the satellite images kept (data/map/satellite-dates/), so none is downloaded twice:

<x>-<y>/<day>.webp              a square on a day, whichever place it was chosen for
looks/<area>/<day>.webp, .json  the small picture of an area on a day, and its clouds
"""

from __future__ import annotations

import io
import json
import os
import shutil
from collections.abc import Iterable
from dataclasses import asdict
from datetime import date
from pathlib import Path

import numpy as np
from PIL import Image

from ..paths import SATELLITE_DATES_DIR
from .clouds import Look
from .cut import Pixels
from .squares import SQUARE_PIXELS, Area, Square

QUALITY = 80


class Store:
    def __init__(self, folder: Path = SATELLITE_DATES_DIR) -> None:
        self.folder = folder

    @property
    def is_writable(self) -> bool:
        """Not when the app runs from an external drive."""
        return self.folder.is_dir() and os.access(self.folder, os.W_OK)

    def square_file(self, square: Square, day: date) -> Path:
        return self.folder / f"{square[0]}-{square[1]}" / f"{day}.webp"

    def look_file(self, area: Area, day: date) -> Path:
        return self.folder / "looks" / area.name / f"{day}.webp"

    def has(self, area: Area, day: date) -> bool:
        return all(self.square_file(square, day).is_file() for square in area.squares())

    def missing(self, area: Area, day: date) -> list[Area]:
        """What's left to download: the whole area, read at once, or its squares not here."""
        left = [square for square in area.squares() if not self.square_file(square, day).is_file()]
        if len(left) == area.across**2:
            return [area]
        return [Area(x, y, 1) for x, y in left]

    def keep(self, area: Area, day: date, picture: Pixels) -> None:
        """Cut into its squares."""
        for square in area.squares():
            write(self.square_file(square, day), webp(picture_of_square(picture, area, square)))

    def look(self, area: Area, day: date) -> Look | None:
        try:
            return Look(**json.loads(self.look_file(area, day).with_suffix(".json").read_text()))
        except OSError:
            return None  # not looked at yet

    def keep_look(self, area: Area, day: date, look: Look, picture: Pixels) -> None:
        file = self.look_file(area, day)
        write(file, webp(picture))
        write(file.with_suffix(".json"), json.dumps(asdict(look)).encode())

    def size(self, squares: Iterable[tuple[Square, date]]) -> int:
        """Their bytes."""
        files = (self.square_file(square, day) for square, day in squares)
        return sum(file.stat().st_size for file in files if file.is_file())

    def delete(self, squares: Iterable[tuple[Square, date]]) -> None:
        for square, day in squares:
            file = self.square_file(square, day)
            file.unlink(missing_ok=True)
            if file.parent.is_dir() and not any(file.parent.iterdir()):
                file.parent.rmdir()

    def delete_looks(self, area: Area) -> None:
        shutil.rmtree(self.folder / "looks" / area.name, ignore_errors=True)


def picture_of_square(picture: Pixels, area: Area, square: Square) -> Pixels:
    left = (square[0] - area.x) * SQUARE_PIXELS
    top = (square[1] - area.y) * SQUARE_PIXELS
    return picture[:, top : top + SQUARE_PIXELS, left : left + SQUARE_PIXELS]


def webp(picture: Pixels) -> bytes:
    """See-through where there's nothing."""
    alpha = np.where(picture.any(axis=0), 255, 0).astype(np.uint8)
    image = Image.fromarray(np.dstack([*picture, alpha]))
    file = io.BytesIO()
    image.save(file, "WEBP", quality=QUALITY)
    return file.getvalue()


def write(file: Path, content: bytes) -> None:
    """Whole or not at all: a download cut leaves no half file."""
    file.parent.mkdir(parents=True, exist_ok=True)
    part = file.with_suffix(f"{file.suffix}.part")
    part.write_bytes(content)
    part.replace(file)
