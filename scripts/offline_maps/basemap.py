"""Fork: offline maps. An area's background map made from its OpenStreetMap extract
(the build's, osm_extract.py) with Planetiler and Protomaps' own profile (Docker
service "basemap", tools/basemap): the same layers, fields and building ids as
Protomaps' files, from the same OpenStreetMap as the rest of the build (one date for
the buildings, their names, the interiors and the sites). Into
data/map/offline-maps/<area>.pmtiles; the world, zoomed out, is still downloaded
(extract.py).

The profile's other inputs (Natural Earth, OpenStreetMap's land and water polygons,
Daylight's land cover, QRank, a font encoding: about 2.5 GB) are downloaded once into
data/downloads/basemap/, by netsafe as every download (not by Planetiler)."""

from __future__ import annotations

import json
from datetime import UTC, datetime
import sys
from pathlib import Path

import netsafe
from data_folders import DATA_DIR, DOWNLOADS_DIR

from . import docker, ui
from .osm_extract import osm_extract
from .pmtiles import read_metadata

BASEMAP_DIR = DOWNLOADS_DIR / "basemap"
# data/ in the container (the image links /tiles/data/sources to its downloads).
MOUNT = "/w"
# Planetiler's working files: a Docker volume on Docker's disk (tools/basemap).
WORK = "/work"
# Its version: Protomaps Basemap 4.15.2 (tools/basemap/Dockerfile pins the commit).
VERSION = "4.15.2"
MAXZOOM = 15
# Its size and time against the area's surface (outline, sea margin included): the
# size from Protomaps' France file (5.39 GB for 774,594 km²); the time provisional,
# to measure on France (docs/plans/data-sources.md).
BYTES_PER_KM2 = 7_000
SECONDS_PER_KM2 = 0.005
# Planetiler reads the world's land, water and Natural Earth whatever the area.
FIXED_SECONDS = 150
# Planetiler's memory: its node locations go to a file (mmap), the rest in Java's
# heap; France fits in this (to be measured, docs/plans/data-sources.md).
JAVA_MEMORY = "12g"

# The profile's other inputs: file name, address, and the Planetiler argument giving
# its path (none: the profile finds it in data/sources/, the image's link to here).
INPUTS: list[tuple[str, str, str | None]] = [
    (
        "natural_earth_vector.gpkg.zip",
        "https://naciscdn.org/naturalearth/packages/natural_earth_vector.gpkg.zip",
        "ne_path",
    ),
    (
        "water-polygons-split-3857.zip",
        "https://osmdata.openstreetmap.de/download/water-polygons-split-3857.zip",
        "osm_water_path",
    ),
    (
        "land-polygons-split-3857.zip",
        "https://osmdata.openstreetmap.de/download/land-polygons-split-3857.zip",
        "osm_land_path",
    ),
    (
        "daylight-landcover.gpkg",
        "https://r2-public.protomaps.com/datasets/daylight-landcover.gpkg",
        "landcover_path",
    ),
    ("qrank.csv.gz", "https://qrank.toolforge.org/download/qrank.csv.gz", None),
    (
        "pgf-encoding.zip",
        "https://wipfli.github.io/pgf-encoding/pgf-encoding.zip",
        None,
    ),
]


def make_basemap(folder: Path, area: str, outline: Path) -> Path:
    """data/map/offline-maps/<area>.pmtiles from the area's extract, cut to its
    outline; written whole or not at all (through a partial file)."""
    fetch_inputs()
    extract = osm_extract(area)
    out = folder / f"{area}.pmtiles"
    partial = folder / f".{area}.partial.pmtiles"
    clip = clip_file(outline, BASEMAP_DIR / f"{area}.clip.geojson")
    args = planetiler_args(inside(extract), inside(clip), inside(partial))
    docker.run_service("basemap", args, DATA_DIR, at=MOUNT)
    partial.replace(out)
    write_manifest(out, area)
    print(f"{ui.human(out.stat().st_size)} -> {out.name}", file=sys.stderr)
    return out


def write_manifest(out: Path, area: str) -> None:
    """<area>.json beside it: made from OpenStreetMap, its edition the OpenStreetMap
    data's date (the menu, the inventory and the backend read "build")."""
    made = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    manifest = {
        "region_id": area,
        "build": osm_edition(read_metadata(out)),
        "made_from": "openstreetmap",
        "profile": f"protomaps {VERSION}",
        "detail": "full",
        "made_at": made,
    }
    out.with_suffix(".json").write_text(json.dumps(manifest, indent=2) + "\n")


def osm_edition(metadata: dict) -> str:
    """The OpenStreetMap data's date a map was made from, as an edition (20261015;
    Planetiler writes it: "2026-10-15T20:21:00Z"), "" if it doesn't say."""
    when = str(metadata.get("planetiler:osm:osmosisreplicationtime", ""))
    return when[:10].replace("-", "") if len(when) >= 10 else ""


def clip_file(outline: Path, clip: Path) -> Path:
    """The area's outline as Planetiler reads one, into `clip`: a feature collection
    (our outline files hold the geometry alone)."""
    geometry = json.loads(outline.read_text())
    feature = {"type": "Feature", "properties": {}, "geometry": geometry}
    clip.write_text(json.dumps({"type": "FeatureCollection", "features": [feature]}))
    return clip


def fetch_inputs() -> None:
    """The profile's other inputs, those not downloaded yet."""
    BASEMAP_DIR.mkdir(parents=True, exist_ok=True)
    for name, url, _ in INPUTS:
        path = BASEMAP_DIR / name
        if path.exists():
            continue
        print(
            f"Downloading {name} (the background map's other data)...", file=sys.stderr
        )
        netsafe.fetch_file(url, path)


def inside(path: Path) -> str:
    """A path under data/ as the container sees it."""
    return f"{MOUNT}/{path.resolve().relative_to(DATA_DIR.resolve())}"


def planetiler_args(extract: str, outline: str, out: str) -> list[str]:
    """Planetiler's command line (paths as the container sees them)."""
    given = [
        f"--{arg}={MOUNT}/downloads/basemap/{name}" for name, _, arg in INPUTS if arg
    ]
    return [
        "java",
        f"-Xmx{JAVA_MEMORY}",
        "-jar",
        "/tiles/protomaps-basemap.jar",
        f"--osm_path={extract}",
        *given,
        f"--clip={outline}",
        f"--output={out}",
        f"--tmpdir={WORK}",
        f"--maxzoom={MAXZOOM}",
        "--nodemap-type=sparsearray",
        "--nodemap-storage=mmap",
        "--force",
    ]
