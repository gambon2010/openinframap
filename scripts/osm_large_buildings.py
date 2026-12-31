#!/usr/bin/env python3
"""
Fork: the large buildings that may be a depot, from OpenStreetMap, into osm_large_building
(schema/fork/osm-objects.sql), replaced whole: depots.sql shows a wholesaler as a depot
when it's in one.

    uv run --project scripts scripts/osm_large_buildings.py [--extract PBF] [--db-url URL]

Run by the region build after the import (build/steps.sh), from the whole extract: the
import's filtered one has no buildings. France has 50 million: about 10 minutes, the rows
kept in data/cache/ for the next build.
"""

import argparse
import csv
import gzip
import math
import shutil
import sys
from collections.abc import Iterable, Iterator
from pathlib import Path

import orjson
import psycopg2

# The build runs scripts isolated (python -I, lib/python.sh): Python doesn't look next
# to them for data_folders and offline_maps.
sys.path.insert(0, str(Path(__file__).resolve().parent))

from data_folders import OSM_CACHE_DIR
from database import DEFAULT_URL
from offline_maps.osm_extract import built_region_extract, osmium_lines, run_osmium
from stamps import is_current, stamp_of, write_stamp

WORK = OSM_CACHE_DIR / "large-buildings"

# A smaller one is a shop, a workshop or a farm's barn as often as a depot (m²).
SMALLEST = 2000
# What OpenStreetMap says is no depot, whoever is registered there.
NO_DEPOT = {
    "apartments", "barn", "castle", "cathedral", "chapel", "church", "civic", "college",
    "cowshed", "detached", "dormitory", "farm", "farm_auxiliary", "government", "grandstand",
    "greenhouse", "hospital", "hotel", "house", "kindergarten", "mall", "museum", "office",
    "parking", "prison", "public", "residential", "retail", "riding_hall", "roof", "school",
    "sports_centre", "sports_hall", "stadium", "stable", "supermarket", "sty", "terrace",
    "train_station", "university",
}  # fmt: skip

# Metres in a degree of latitude, and of longitude at the equator.
LATITUDE_DEGREE, LONGITUDE_DEGREE = 110_574, 111_320


def main() -> None:
    args = parse_args()
    connection = psycopg2.connect(args.db_url)
    extract = args.extract or built_region_extract(connection)
    OSM_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    name = extract.name.removesuffix(".osm.pbf") + ".large-buildings.csv.gz"
    rows = OSM_CACHE_DIR / name
    stamp_file, stamp = Path(f"{rows}.stamp"), stamp_of([extract], [Path(__file__)])
    if is_current(stamp_file, stamp):
        print("The large buildings read from this extract already: loading them.")
    else:
        stamp_file.unlink(missing_ok=True)
        write_rows(rows, large_buildings(buildings(extract)))
        write_stamp(stamp_file, stamp)
    print(f"{load(connection, rows):,} large buildings.")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--db-url", default=DEFAULT_URL)
    parser.add_argument(
        "--extract", type=Path, help="an OpenStreetMap extract (.osm.pbf)"
    )
    return parser.parse_args()


def buildings(extract: Path) -> Iterator[bytes]:
    """The extract's buildings as GeoJSON, one a line, as osmium reads them (France's
    would fill 15 GB)."""
    WORK.mkdir(parents=True, exist_ok=True)
    cut = WORK / "buildings.osm.pbf"
    try:
        run_osmium("tags-filter", extract, "wr/building", "-o", cut, "--overwrite")
        yield from osmium_lines(
            "export", cut, "-f", "geojsonseq", "-a", "type,id",
            "--geometry-types=polygon", "-x", "print_record_separator=false", "-o", "-",
        )  # fmt: skip
    finally:
        shutil.rmtree(WORK, ignore_errors=True)


def large_buildings(lines: Iterable[bytes]) -> Iterator[tuple[str, int, str]]:
    """Those that may be a depot: OpenStreetMap id, area in m², shape (GeoJSON)."""
    for line in lines:
        feature = orjson.loads(line)
        area = square_metres(feature["geometry"])
        tags = feature["properties"]
        if area >= SMALLEST and tags.get("building") not in NO_DEPOT:
            osm_id = tags["@type"][0] + str(tags["@id"])
            yield osm_id, round(area), orjson.dumps(feature["geometry"]).decode()


def square_metres(geometry: dict) -> float:
    """A polygon's area, its courtyards counted: near enough to tell a large one."""
    several = geometry["type"] == "MultiPolygon"
    polygons = geometry["coordinates"] if several else [geometry["coordinates"]]
    return sum(ring_area(outline) for outline, *_ in polygons)


def ring_area(ring: list[list[float]]) -> float:
    west, south = ring[0]
    degrees = sum(
        (x1 - west) * (y2 - south) - (x2 - west) * (y1 - south)
        for (x1, y1), (x2, y2) in zip(ring, ring[1:], strict=False)
    )
    east_west = math.cos(math.radians(south)) * LONGITUDE_DEGREE
    return abs(degrees) / 2 * east_west * LATITUDE_DEGREE


def write_rows(file: Path, rows: Iterable[tuple[str, int, str]]) -> None:
    with gzip.open(file, "wt", encoding="utf-8", newline="") as out:
        csv.writer(out).writerows(rows)


def load(connection, rows: Path) -> int:
    """osm_large_building replaced by the rows, in one transaction; how many."""
    with connection, connection.cursor() as cur:
        cur.execute("CREATE TEMP TABLE building_in (osm_id text, area int, shape text)")
        with gzip.open(rows, "rt", encoding="utf-8") as file:
            cur.copy_expert("COPY building_in FROM STDIN WITH (FORMAT csv)", file)
        cur.execute("TRUNCATE osm_large_building")
        cur.execute(
            """INSERT INTO osm_large_building
               SELECT osm_id, area, ST_Transform(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(shape), 4326)), 3857)
                 FROM building_in"""
        )
        count = cur.rowcount
        cur.execute("ANALYZE osm_large_building")
    return count


if __name__ == "__main__":
    main()
