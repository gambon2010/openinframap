"""Fork: offline maps. An area's OpenStreetMap extract, and things cut out of it
with osmium (in Docker) beside its background map, for the backend's zoomed out
build: its railways (railways.py), its taxiways (taxiways.py).

The extract is the region build's (data/downloads/osm/<area>-latest.osm.pbf), downloaded from
Geofabrik if it isn't there (France: 5 GB, kept for the next build)."""

from __future__ import annotations

import os
import sys
from collections.abc import Iterator
from pathlib import Path

import netsafe

from . import docker
from .regions import GEOFABRIK_INDEX, OSM_DIR, Index


def osm_extract(area: str) -> Path:
    """The area's OpenStreetMap extract, downloaded if it isn't there yet."""
    path = extract_file(area)
    if path.exists():
        return path
    url = Index(str(GEOFABRIK_INDEX)).pbf_url(area)
    if not url:
        sys.exit(f"{area}: Geofabrik has no OpenStreetMap extract of it.")
    print(f"Downloading {area}'s OpenStreetMap extract...", file=sys.stderr)
    path.parent.mkdir(parents=True, exist_ok=True)
    netsafe.fetch_file(url, path, progress=downloaded_counter())
    print(file=sys.stderr)
    return path


def extract_file(area: str) -> Path:
    return OSM_DIR / f"{area}-latest.osm.pbf"


def downloaded_counter():
    """progress(n) for fetch_file: how much has arrived so far."""
    done = 0

    def show(n: int) -> None:
        nonlocal done
        done += n
        print(
            f"\r  {done / 1e9:.1f} GB downloaded", end="", file=sys.stderr, flush=True
        )

    return show


def cut_out(area: str, out: Path, filters: list[str]) -> None:
    """What osmium's tags-filter `filters` keep of the area's extract, into `out`
    (the ways' nodes with them), whole or not at all."""
    partial = out.with_name(f".{out.name}")
    run_osmium("tags-filter", osm_extract(area), *filters, "-o", partial, "--overwrite")
    partial.replace(out)


def is_cut_out(area: str, out: Path) -> bool:
    """Whether `out` was cut out already, of the extract there now (not of one an update
    has replaced since)."""
    if not out.exists():
        return False
    extract = extract_file(area)
    return not extract.exists() or out.stat().st_mtime >= extract.stat().st_mtime


def run_osmium(*args: str | Path) -> None:
    """osmium (in Docker) with `args`; the files among them are Paths."""
    command, mount = mounted(args)
    docker.run_service("osmium", command, mount, at="/w")


def osmium_lines(*args: str | Path) -> Iterator[bytes]:
    """The same, giving what osmium writes, a line at a time."""
    command, mount = mounted(args)
    return docker.service_lines("osmium", command, mount, at="/w")


def mounted(args: tuple[str | Path, ...]) -> tuple[list[str], Path]:
    """osmium's command with its files seen through the one folder holding them all, and
    that folder, to mount."""
    files = [arg.resolve() for arg in args if isinstance(arg, Path)]
    mount = Path(os.path.commonpath([file.parent for file in files]))

    def inside(arg: str | Path) -> str:
        if isinstance(arg, Path):
            return f"/w/{arg.resolve().relative_to(mount)}"
        return arg

    return ["osmium", *map(inside, args)], mount


def built_region_extract(connection) -> Path:
    """The extract of the region the database was built for (oim_build_info;
    data/downloads/osm/<region>-latest.osm.pbf); exits if it isn't there."""
    with connection.cursor() as cur:
        cur.execute("SELECT value FROM oim_build_info WHERE key = 'region_id'")
        row = cur.fetchone()
    path = extract_file(row[0]) if row else None
    if not path or not path.exists():
        sys.exit(
            f"No extract of the built region in {OSM_DIR}: give one with --extract."
        )
    return path
