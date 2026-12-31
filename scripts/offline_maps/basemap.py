"""Fork: offline maps. An area's background map made from its OpenStreetMap extract
(the build's, osm_extract.py) with Planetiler and Protomaps' own profile (Docker
service "basemap", tools/basemap): the same layers, fields and building ids as
Protomaps' files, from the same OpenStreetMap as the rest of the build (one date for
the buildings, their names, the interiors and the sites). Into
data/map/offline-maps/<area>.pmtiles; the world, zoomed out, is still downloaded
(extract.py).

The profile's other inputs (Natural Earth, OpenStreetMap's land and water polygons,
Daylight's land cover, QRank, a font encoding: about 2.5 GB) are downloaded once into
data/sources/basemap/, by netsafe as every download (not by Planetiler)."""

from __future__ import annotations

import json
import sys
from datetime import UTC, datetime
from pathlib import Path

import psycopg2

import netsafe
from data_folders import CACHE_DIR, DATA_DIR, SOURCES_DIR
from database import DEFAULT_URL
from stamps import is_current, stamp_of, write_stamp

from . import building_heights, docker, ui
from .osm_extract import osm_extract
from .pmtiles import read_metadata

BASEMAP_DIR = SOURCES_DIR / "basemap"
# The area's outline and numbering areas while a map is made, and its stamp.
MAKING_DIR = CACHE_DIR / "basemap"
# The code a map is made by (map_stamp): this file, and the image's (tools/basemap).
TOOLS = Path(__file__).resolve().parents[2] / "tools" / "basemap"
MAP_CODE = [
    Path(__file__).resolve(),
    TOOLS / "Dockerfile",
    TOOLS / "basemap.patch",
    *sorted((TOOLS / "src").rglob("*.java")),
]
# data/ in the container (the image links /tiles/data/sources to its inputs).
MOUNT = "/w"
# Planetiler's working files: a Docker volume on Docker's disk (tools/basemap).
WORK = "/work"
# Its version: Protomaps Basemap 4.15.2 (tools/basemap/Dockerfile pins the commit).
VERSION = "4.15.2"
MAXZOOM = 15
# Its size and time against the area's surface (outline, sea margin included),
# measured on France (2026-11-30: 774,594 km², 6.0 GB with its buildings' numbers,
# 22 minutes on 32 threads).
BYTES_PER_KM2 = 7_800
SECONDS_PER_KM2 = 0.0015
# Planetiler reads the world's land, water and Natural Earth whatever the area.
FIXED_SECONDS = 150
# The buildings' numbering areas, as BuildingNumbers.java reads them (its AREAS_PROPERTY).
NUMBERING_AREAS_PROPERTY = "oim.numbering.areas"
# Whether the database has them (the extra data imported: France).
HAS_AREAS = "SELECT to_regclass('extra.numbering_area') IS NOT NULL"
# Those over an outline (GeoJSON, degrees), each with its prefix.
AREAS_OVER = """
    SELECT prefix, ST_AsGeoJSON(ST_Transform(geometry, 4326), 7) FROM extra.numbering_area
     WHERE geometry && ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326), 3857)
       AND ST_Intersects(geometry, ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326), 3857))
"""
# The folder of IGN's building heights, as BuildingHeights.java reads it (its
# FOLDER_PROPERTY).
BUILDING_HEIGHTS_PROPERTY = "oim.building.heights"
# The départements whose building heights a map has, in its manifest.
HEIGHTS_FIELD = "building_heights"
# Planetiler's memory: its node locations go to a file (mmap, on Docker's disk), the
# rest in Java's heap; France ran in this, with the computer's other programs.
JAVA_MEMORY = "8g"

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


def make_basemap(
    folder: Path, area: str, outline: Path, db_url: str = DEFAULT_URL
) -> Path:
    """data/map/offline-maps/<area>.pmtiles from the area's extract, cut to its
    outline, with its buildings' numbers where the database has numbering areas;
    written whole or not at all (through a partial file). Kept as it is when made from
    the same already (map_stamp: France, 22 minutes saved)."""
    fetch_inputs()
    extract = osm_extract(area)
    out = folder / f"{area}.pmtiles"
    # Deleted since the map there was made: without them, its buildings would quietly
    # go back to 5 m.
    building_heights.fetch_missing(heights_in(out))
    MAKING_DIR.mkdir(parents=True, exist_ok=True)
    stamp_file = MAKING_DIR / f"{area}.stamp"
    clip = clip_file(outline, MAKING_DIR / f"{area}.clip.geojson")
    areas = numbering_areas(
        outline, MAKING_DIR / f"{area}.numbering-areas.geojson", db_url
    )
    try:
        stamp = map_stamp(extract, outline, areas)
        if out.exists() and is_current(stamp_file, stamp):
            print(
                f"{out.name}: made from the same extract and areas already, kept.",
                file=sys.stderr,
            )
            return out
        stamp_file.unlink(missing_ok=True)
        run_planetiler(folder, area, extract, clip, areas)
    finally:
        # Made again each time (France's numbering areas: 300 MB).
        for working in (clip, areas):
            if working:
                working.unlink(missing_ok=True)
    write_stamp(stamp_file, stamp)
    return out


def map_stamp(extract: Path, outline: Path, areas: Path | None) -> str:
    """What a map is made from: the extract, IGN's building heights and the profile's
    other inputs, the outline, the numbering areas, the code (this file, the image's)."""
    inputs = [BASEMAP_DIR / name for name, _, _ in INPUTS]
    data = [extract, *building_heights.files(), *inputs]
    code = [outline, *MAP_CODE, *([areas] if areas else [])]
    return stamp_of(data, code)


def run_planetiler(
    folder: Path, area: str, extract: Path, clip: Path, areas: Path | None
) -> Path:
    """Planetiler, then its file in place with its manifest."""
    out = folder / f"{area}.pmtiles"
    partial = folder / f".{area}.partial.pmtiles"
    args = planetiler_args(
        inside(extract), inside(clip), inside(partial), inside(areas) if areas else None
    )
    docker.run_service("basemap", args, DATA_DIR, at=MOUNT)
    partial.replace(out)
    write_manifest(out, area)
    print(f"{ui.human(out.stat().st_size)} -> {out.name}", file=sys.stderr)
    return out


def numbering_areas(outline: Path, out: Path, db_url: str) -> Path | None:
    """The areas buildings are numbered in (extra.numbering_area: France's communes and
    neighbourhoods, from the extra data) over the outline, into `out` (GeoJSON, each
    with its prefix); None without them (another country, or not imported): no
    numbers then."""
    try:
        connection = psycopg2.connect(db_url)
    except psycopg2.OperationalError:
        print(
            "No database: the background map without its buildings' numbers.",
            file=sys.stderr,
        )
        return None
    with connection, connection.cursor() as cur:
        cur.execute(HAS_AREAS)
        found = cur.fetchone()
        rows = []
        if found and found[0]:
            cur.execute(AREAS_OVER, (outline.read_text(), outline.read_text()))
            rows = cur.fetchall()
    connection.close()
    if not rows:
        return None
    features = [
        {
            "type": "Feature",
            "properties": {"prefix": prefix},
            "geometry": json.loads(shape),
        }
        for prefix, shape in rows
    ]
    out.write_text(json.dumps({"type": "FeatureCollection", "features": features}))
    return out


def heights_in(out: Path) -> list[str]:
    """The départements whose building heights a map already made has (its manifest)."""
    manifest = out.with_suffix(".json")
    if not manifest.exists():
        return []
    return json.loads(manifest.read_text()).get(HEIGHTS_FIELD, [])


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
        HEIGHTS_FIELD: building_heights.there(),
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


def command_missing_sources(args) -> None:
    """What making the area's map would download first, a line each: address (none for
    the building heights), a tab, what it is."""
    for name, url, _ in INPUTS:
        if not (BASEMAP_DIR / name).exists():
            print(f"{url}\t{name}")
    wanted = heights_in(Path(args.maps_dir) / f"{args.area}.pmtiles")
    missing = building_heights.missing(wanted)
    if missing:
        size = ui.human(len(missing) * building_heights.ARCHIVE_BYTES)
        print(f"\tthe building heights of {len(missing)} départements, about {size}")


def inside(path: Path) -> str:
    """A path under data/ as the container sees it."""
    return f"{MOUNT}/{path.resolve().relative_to(DATA_DIR.resolve())}"


def planetiler_args(
    extract: str, outline: str, out: str, areas: str | None
) -> list[str]:
    """Planetiler's command line (paths as the container sees them); with `areas`, the
    buildings' numbers (tools/basemap/src: BuildingNumbers); with IGN's building
    heights if they were fetched (BuildingHeights)."""
    given = [f"--{arg}={inside(BASEMAP_DIR / name)}" for name, _, arg in INPUTS if arg]
    numbers = [f"-D{NUMBERING_AREAS_PROPERTY}={areas}"] if areas else []
    heights = (
        [f"-D{BUILDING_HEIGHTS_PROPERTY}={inside(building_heights.FOLDER)}"]
        if building_heights.files()
        else []
    )
    return [
        "java",
        f"-Xmx{JAVA_MEMORY}",
        *numbers,
        *heights,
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
