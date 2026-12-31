"""Fork: satellite imagery. IGN's aerial photos of France (BD ORTHO, 20 cm), as the
files IGN publishes for bulk use, one département at a time: IGN's tile server
blocks a computer that asks for its tiles by the million (2026-11-06).

For each département: find its latest edition (IGN's download service, an Atom
listing), download its 7z archive (parts of 4 GB, a few at once, resumed where they
stopped, each checked against IGN's md5), extract the JPEG 2000 images, turn them
into WebP web tiles to the zoom asked for (GDAL), and keep only that: one PMTiles
file per département (<area>.sat-detailed-fr_ign.pmtiles). The archive and the
images are deleted as soon as they've been used, so the disk holds one
département's at a time. A département already there to that zoom is skipped.

service.py: which edition; archive.py: its images; tiles.py: the web tiles; units.py: the départements, for the offline maps menu; here: the command."""

from __future__ import annotations

import errno
import shutil
import sys
from pathlib import Path

import netsafe

from .. import inventory
from ..departements import unit_code, unit_name
from ..gdal import to_pmtiles
from ..ign_downloads import download_archive
from ..pmtiles import read_header
from .archive import extract, extracted_images
from .service import edition_date, latest_edition
from .tiles import TILER_IMAGE, make_tiles
from .units import (
    jobs,
    noted,
    unit_estimate,
    unit_file,
    unit_of,
    units_in,
    work_of,
)

__all__ = [
    "DOWNLOAD_BYTES_PER_SECOND",
    "TILER_IMAGE",
    "command_bdortho",
    # What inventory.converter's modules have (units.py).
    "jobs",
    "unit_code",
    "unit_estimate",
    "unit_file",
    "unit_name",
    "unit_of",
    "units_in",
]

# How fast IGN's download service sends its files (several at once), for the
# times shown before a download.
DOWNLOAD_BYTES_PER_SECOND = 3_000_000


def have_zoom(path: Path) -> int | None:
    """The last zoom of a département's file, None if it isn't there."""
    header = read_header(path)
    return header.maxzoom if header else None


def command_bdortho(args) -> None:
    """Download and convert départements one after the other (bdortho --dept 67
    68), one download at a time (the offline maps' lock)."""
    folder = Path(args.maps_dir).resolve()
    count = len(args.dept)
    what = f"IGN {count} département{'s' if count > 1 else ''} to zoom {args.maxzoom}"
    try:
        with inventory.lock(folder, what):
            for n, code in enumerate(args.dept, 1):
                one_departement(args, folder, code, f"[{n}/{count}]")
    except inventory.Busy as busy:
        sys.exit(f"Another download is running: {busy}.")


def one_departement(args, folder: Path, code: str, counter: str) -> None:
    """A département's photos downloaded and made into its file, unless it's there."""
    out = unit_file(folder, code)
    have = have_zoom(out)
    label = f"{counter} {unit_name(code)} ({code})"
    if have is not None and have >= args.maxzoom:
        say(f"{label}: already there to zoom {have}.")
        return
    # Kept between runs: a stopped download goes on from there.
    work = work_of(folder, code)
    work.mkdir(exist_ok=True)
    (work / "stopped").unlink(missing_ok=True)
    try:
        images = photos(args, code, work, label)
        say(
            f"{label}: making the tiles to zoom {args.maxzoom} ({len(images)} images)..."
        )
        (work / "tiles.mbtiles").unlink(missing_ok=True)
        mbtiles = make_tiles(images, work, args.maxzoom, args.tiler_image, code)
        to_pmtiles(mbtiles, out, args.pmtiles_image)
    except BaseException as stopped:
        # Why, for the offline maps menu (Resume).
        (work / "stopped").write_text(stop_reason(stopped) + "\n")
        raise
    edition = noted(work / "edition")
    shutil.rmtree(work)
    inventory.record(folder, out.name, edition=edition)
    say(f"{label}: done -> {out.name}")


def photos(args, code: str, work: Path, label: str) -> list[Path]:
    """A département's images in its work folder: those extracted before a stop, else
    IGN's latest edition, downloaded and extracted."""
    images_dir = work / "images"
    images = extracted_images(work, images_dir)
    if images:
        return images
    say(f"{label}: looking for IGN's latest photos...")
    resource = latest_edition(code)
    (work / "edition").write_text(edition_date(resource) + "\n")
    say(f"{label}: downloading {resource}")
    # A speed cap for IGN's download service (MB/s), all parts together.
    limit = netsafe.RateLimit(args.max_rate * 1e6) if args.max_rate else None
    first_part = download_archive(resource, work, limit)
    say(f"{label}: extracting...")
    return extract(first_part, images_dir, args.gdal_image)


def say(message: str) -> None:
    print(message, file=sys.stderr)


def stop_reason(stopped: BaseException) -> str:
    if isinstance(stopped, netsafe.ServerStopped):
        return "server blocked"
    if isinstance(stopped, netsafe.ConnectionLost):
        return "no connection"
    if isinstance(stopped, KeyboardInterrupt):
        return "interrupted"
    if isinstance(stopped, OSError) and stopped.errno == errno.ENOSPC:
        return "disk full"
    return "failed"
