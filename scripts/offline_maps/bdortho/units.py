"""IGN's aerial photos: the départements as the offline maps menu's units
(sources/fr_ign.py: units). A converter of a source fetched as files, one unit at a
time, has these: the units in an area, their names, how big they are, which unit a file
is, the jobs stopped half-way."""

from __future__ import annotations

import math
from pathlib import Path

from ..departements import DEPARTEMENTS
from ..sources import AERIAL_FIRST_ZOOM, EARTH_CIRCUMFERENCE_M, SOURCES
from .service import EDITION

# Sizes (sources/fr_ign.py): the archive per km², and a WebP tile on average.
ARCHIVE_BYTES_PER_KM2 = SOURCES["fr_ign"].read_per_km2
WEBP_TILE_BYTES = SOURCES["fr_ign"].tile_bytes
# A département's work folder (kept between runs: a stopped download goes on).
WORK_PREFIX = ".bdortho-"


def area_name(code: str) -> str:
    """A département's file name: fr-67 (<area>.sat-detailed-fr_ign.pmtiles)."""
    return f"fr-{code.lower()}"


def unit_file(folder: Path, code: str) -> Path:
    """A département's tiles: <folder>/fr-67.sat-detailed-fr_ign.pmtiles."""
    return folder / f"{area_name(code)}.sat-detailed-fr_ign.pmtiles"


def units_in(region: str, within) -> list[str]:
    """The départements in an area (france, alsace, europe...), by code; within(a,
    b): whether region a is region b or inside it (Geofabrik's index)."""
    return [
        code
        for code, (_, _, _, home) in DEPARTEMENTS.items()
        if region == "world" or within(home, region)
    ]


def tiles_of(code: str, maxzoom: int, minzoom: int = AERIAL_FIRST_ZOOM) -> int:
    """The tiles a département's file has, its zooms minzoom to maxzoom (its
    area over a tile's at its latitude)."""
    _, km2, (_, south, _, north), _ = DEPARTEMENTS[code]
    stretch = math.cos(math.radians((south + north) / 2))
    total = 0
    for z in range(minzoom, maxzoom + 1):
        side_km = EARTH_CIRCUMFERENCE_M / 2**z * stretch / 1000
        total += math.ceil(km2 / side_km**2)
    return total


def unit_estimate(codes: list[str], maxzoom: int) -> dict:
    """What downloading these départements to a zoom takes: kept on disk, read."""
    return {
        "bytes": sum(tiles_of(c, maxzoom) for c in codes) * WEBP_TILE_BYTES,
        "download": sum(DEPARTEMENTS[c][1] for c in codes) * ARCHIVE_BYTES_PER_KM2,
    }


def unit_name(code: str) -> str:
    return DEPARTEMENTS[code][0]


def unit_code(typed: str) -> str:
    """A département's code as typed ("2a", "1"): "2A", "01"."""
    return typed.upper() if typed[-1:].isalpha() else typed.zfill(2)


def unit_of(file_area: str) -> str | None:
    """The département of a file's area name (fr-67 → 67, fr-2a → 2A)."""
    code = file_area.removeprefix("fr-").upper()
    return code if file_area.startswith("fr-") and code in DEPARTEMENTS else None


def work_of(folder: Path, code: str) -> Path:
    return folder / f"{WORK_PREFIX}{code}"


def jobs(folder: Path) -> list[dict]:
    """The départements started and not finished (their work folders)."""
    return [
        job_of(work)
        for work in sorted(folder.glob(f"{WORK_PREFIX}*"))
        if work.is_dir() and work.name.removeprefix(WORK_PREFIX) in DEPARTEMENTS
    ]


def job_of(work: Path) -> dict:
    """A work folder's job: how far the download got (bytes so far, of about how
    many), why it stopped if it said, the edition."""
    code = work.name.removeprefix(WORK_PREFIX)
    archive = [f for f in work.glob("*.7z.*") if f.is_file()]
    expected = DEPARTEMENTS[code][1] * ARCHIVE_BYTES_PER_KM2
    converting = (work / "images").exists()
    have = expected if converting else sum(f.stat().st_size for f in archive)
    return {
        "unit": code,
        "work": work.name,
        "have": have,
        "of": max(expected, have),
        "phase": "converting" if converting else "download",
        "reason": noted(work / "stopped"),
        "edition": noted(work / "edition") or edition_of_files(archive),
    }


def noted(note: Path) -> str:
    """What a work folder's note says ("stopped", "edition"), "" without one."""
    return note.read_text().strip() if note.exists() else ""


def edition_of_files(archive: list[Path]) -> str:
    """The edition's date in the name of an archive's parts, "" if none tells."""
    for part in archive:
        found = EDITION.match(part.name.split(".")[0])
        if found:
            return found[4]
    return ""
