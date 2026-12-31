"""Fork: France's building heights, from IGN's BD TOPO, one département at a time: its
archive downloaded (300 MB on average), its buildings' outlines and heights kept
(<FOLDER>/fr-67.heights, 25 MB on average), the rest deleted (2 GB unpacked). The
next background map made takes them (basemap.py; tools/basemap: BuildingHeights.java).
Fetched by hand: 30 GB of downloads, for a map that works without."""

from __future__ import annotations

import re
import shutil
import sys
from pathlib import Path

from data_folders import CACHE_DIR, SOURCES_DIR

from . import docker
from .departements import DEPARTEMENTS, area_name, unit_code, unit_name
from .ign_downloads import download_archive, editions, first_served, unpack
from .sources import GDAL_IMAGE

FOLDER = SOURCES_DIR / "building-heights"
# Where an archive is downloaded and unpacked.
WORK = CACHE_DIR / "building-heights"
SUFFIX = ".heights"
DATASET = "BDTOPO"
# A département's archive, on average.
ARCHIVE_BYTES = 300_000_000
# Every theme, in a GeoPackage, Lambert 93 (IGN has no smaller one with the buildings).
EDITION = re.compile(
    r"^BDTOPO_(\d+)-(\d+)_TOUSTHEMES_GPKG_LAMB93_D(\w{3})_(\d{4}-\d{2}-\d{2})$"
)
WANTED = "*.gpkg"
# The backend's step that keeps the buildings (its Python has the geometry libraries).
MODULE = "src.fork.background_build.building_heights"


def files() -> list[Path]:
    """The départements' files there are."""
    return sorted(FOLDER.glob(f"*{SUFFIX}"))


def there() -> list[str]:
    """The codes of the départements whose file there is, in order."""
    return [code for code in DEPARTEMENTS if file_of(code).exists()]


def command_building_heights(args) -> None:
    """The heights of these départements, those not there yet (building-heights)."""
    codes = [unit_code(typed) for typed in args.dept]
    say(f"{len(set(codes) & set(there()))} of {len(codes)} départements already there.")
    fetch_missing(codes, args.gdal_image)


def fetch_missing(codes: list[str], gdal_image: str = GDAL_IMAGE) -> None:
    """The files of these départements that aren't there."""
    wanted = missing(codes)
    for n, code in enumerate(wanted, 1):
        say(f"Building heights [{n}/{len(wanted)}]: {unit_name(code)} ({code})")
        fetch_departement(code, gdal_image)


def missing(codes: list[str]) -> list[str]:
    return [code for code in codes if not file_of(code).exists()]


def file_of(code: str) -> Path:
    return FOLDER / f"{area_name(code)}{SUFFIX}"


def fetch_departement(code: str, gdal_image: str) -> None:
    """One département's file. Its work folder is kept if it stops: the download goes
    on from there."""
    resource = first_served(editions(DATASET, EDITION, code))
    if resource is None:
        raise RuntimeError(f"IGN serves no buildings of département {code}.")
    work = WORK / area_name(code)
    unpacked = work / "unpacked"
    unpacked.mkdir(parents=True, exist_ok=True)
    archive = download_archive(resource, work)
    unpack(archive, unpacked, WANTED, gdal_image)
    [gpkg] = unpacked.rglob(WANTED)
    FOLDER.mkdir(parents=True, exist_ok=True)
    keep_buildings(gpkg, work / file_of(code).name).replace(file_of(code))
    shutil.rmtree(work)


def keep_buildings(gpkg: Path, out: Path) -> Path:
    """The buildings' heights out of a GeoPackage under WORK, into `out` there."""
    paths = [f"/work/{path.relative_to(WORK)}" for path in (gpkg, out)]
    python = "/app/.venv/bin/python"
    # As root: the backend image's Python is root's.
    docker.run_service(
        "backend",
        [python, "-m", MODULE, *paths],
        WORK,
        at="/work",
        as_root=True,
    )
    return out


def say(message: str) -> None:
    print(message, file=sys.stderr)
