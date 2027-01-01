#!/usr/bin/env python3
"""
Fork: the fork's own OpenStreetMap objects, each once, into osm_object
(schema/fork/osm-objects.sql), replaced whole: named buildings, interiors' pieces,
named points of interest, places and critical sites (the rules:
osm_object_kinds.py), each marked with what the fork uses it as; and, from the same
read, the named streets, waterways, lakes, bridges, peaks and passes the search
groups, a piece each, into osm_named_way (osm_named_ways.py). The rest of the fork
reads them through views (osm_building_name, osm_site, osm_place) or from it
(indoor.py).

    uv run --project scripts scripts/osm_objects.py [--extract PBF] [--db-url URL]

Run by the region build after the import (build/steps.sh, load_osm_objects), before
the SQL that reads it (places, sites, the search).

From the whole extract (the import's filtered one keeps infrastructure only), in two
osmium passes, as osmium keeps objects with one tag or another, never two at once
(a building and a name): the named objects, the interiors' and places' tags and the
sites' keys first (France: about 1.5 GB), then among them those with a key the fork
uses, each as GeoJSON; here, what each is. The
relations grouping an object's pieces (a campus, a church and its churchyard) are
made a shape of from their members (osm_groups.py): osmium's export doesn't.
"""

import argparse
import csv
import gzip
import json
import shutil
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Literal

import psycopg2

# The build runs scripts isolated (python -I, lib/python.sh): Python doesn't look next
# to them for data_folders and offline_maps.
sys.path.insert(0, str(Path(__file__).resolve().parent))

from data_folders import OSM_CACHE_DIR
from database import DEFAULT_URL
from offline_maps.osm_extract import built_region_extract, run_osmium
from osm_groups import GROUPS, cut_groups, group_relations, member_rows
from osm_markers import marker_kind, marker_row
from osm_markers import expressions as marker_expressions
from osm_named_ways import named_way_kind, named_way_row
from osm_named_ways import expressions as named_way_expressions
from osm_object_kinds import AREA_PLACES, POINT_ONLY_PLACES, SITES
from osm_objects_load import (
    MARKERS_FILE,
    MEMBERS_FILE,
    NAMED_WAYS_FILE,
    OBJECTS_FILE,
    load_objects,
)
from stamps import is_current, stamp_of, write_stamp

# Where the cut's files go while it runs (removed after).
WORK = OSM_CACHE_DIR / "osm-objects"
# The code the rows kept for the next build (rows_folder) are made by: those made from
# the same extract by the same code are reused.
HERE = Path(__file__).resolve().parent
CODE = [
    HERE / "osm_objects.py",
    HERE / "osm_groups.py",
    HERE / "osm_object_kinds.py",
    HERE / "osm_named_ways.py",
    HERE / "osm_markers.py",
]

# A point of interest: named, with one of these (docs/plans/archive/poi-search.md).
POI_KEYS = ("shop", "amenity", "office", "craft", "tourism", "leisure", "healthcare")
# A piece of a building's interior (indoor.py says which kind).
INDOOR_KEYS = ("indoor", "level", "repeat_on")
# Mappers' bookkeeping nothing in the fork reads (France: 54 MB of "source" alone):
# left out of the tags kept, by key or key prefix.
BOOKKEEPING = (
    "source",
    "note",
    "fixme",
    "FIXME",
    "check_date",
    "survey:date",
    "created_by",
    "ref:FR:SIREN",
    "ref:FR:NAF",
)
# Bookkeeping kept where there are opening hours: when someone last looked that they're
# right (schema/fork/poi.sql: hours_checked).
HOURS_CHECKED = ("check_date", "check_date:opening_hours")
# osmium's geometry types that are areas.
AREAS = ("Polygon", "MultiPolygon")


def main() -> None:
    args = parse_args()
    connection = psycopg2.connect(args.db_url)
    extract = args.extract or built_region_extract(connection)
    rows = rows_folder(extract)
    stamp = stamp_of([extract], CODE)
    if is_current(rows / "stamp", stamp):
        print("The objects' rows made from this extract already: loading them.")
    else:
        make_rows(extract, rows, stamp)
    count = load_objects(connection, rows)
    print(f"{count:,} OpenStreetMap objects.")


def rows_folder(extract: Path) -> Path:
    """Where an extract's objects' rows are kept for the next build
    (france-latest.objects/; about 0.5 GB for France)."""
    return OSM_CACHE_DIR / (extract.name.removesuffix(".osm.pbf") + ".objects")


def make_rows(extract: Path, rows: Path, stamp: str) -> None:
    """The extract's objects and the groups' members as rows (compressed CSV) in
    `rows`, stamped once whole."""
    rows.mkdir(parents=True, exist_ok=True)
    (rows / "stamp").unlink(missing_ok=True)
    try:
        kept, lines = cut_objects(extract, WORK)
        relations, members = cut_groups(kept, WORK)
        write_line_rows(lines, rows)
        append_rows(rows / OBJECTS_FILE, group_object_rows(relations))
        write_rows(rows / MEMBERS_FILE, member_rows(relations, members))
    finally:
        shutil.rmtree(WORK, ignore_errors=True)
    write_stamp(rows / "stamp", stamp)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--db-url", default=DEFAULT_URL)
    parser.add_argument(
        "--extract", type=Path, help="an OpenStreetMap extract (.osm.pbf)"
    )
    return parser.parse_args()


def site_key(tags: dict[str, str]) -> str | None:
    """The key that makes an object a site (SITES), the first in their order; None if
    it isn't one."""
    for key, values in SITES.items():
        value = tags.get(key)
        if value is not None and (values is None or value in values):
            return key
    return None


def is_place(tags: dict[str, str], is_point: bool, is_area: bool) -> bool:
    """A place: any of them as a point, only the settlements and islands as an area."""
    place = tags.get("place")
    if is_point:
        return place in AREA_PLACES or place in POINT_ONLY_PLACES
    return is_area and place in AREA_PLACES


def expressions() -> list[str]:
    """osmium's tags-filter expressions finding every site and place: a key with its
    values ("nwr/landuse=landfill,military,port"), or a key alone (any value)."""
    found = [
        f"nwr/{key}" if values is None else f"nwr/{key}={','.join(sorted(values))}"
        for key, values in sorted(SITES.items())
    ]
    places = sorted({*AREA_PLACES, *POINT_ONLY_PLACES})
    return [*found, f"nwr/place={','.join(places)}"]


def what_it_is(tags: dict[str, str], geometry_type: str) -> list[str]:
    """What the fork uses an object as: building, indoor, poi, place, site (none: not
    kept). Points are nodes, areas closed ways and multipolygons (imposm's sense)."""
    named = bool(tags.get("name"))
    is_point = geometry_type == "Point"
    is_area = geometry_type in AREAS
    found = []
    if named and is_area and tags.get("building", "no") != "no":
        found.append("building")
    if any(key in tags for key in INDOOR_KEYS) and tags.get("indoor") != "no":
        found.append("indoor")
    if named and any(tags.get(key, "no") != "no" for key in POI_KEYS):
        found.append("poi")
    if is_place(tags, is_point, is_area):
        found.append("place")
    if (is_point or is_area) and site_key(tags):
        found.append("site")
    return found


def cut_objects(extract: Path, work: Path) -> tuple[Path, Path]:
    """The extract's objects the fork may use (an .osm.pbf), and as GeoJSON, one
    feature a line, each with its OpenStreetMap kind and id (@type, @id)."""
    work.mkdir(parents=True, exist_ok=True)
    used, kept, lines = (
        work / "used.osm.pbf",
        work / "kept.osm.pbf",
        work / "objects.geojsonseq",
    )
    found_alone = [
        *[f"nwr/{key}" for key in INDOOR_KEYS],
        *expressions(),
        *marker_expressions(),
        GROUPS,
    ]
    # Among the named: their keys, whatever the value (a building, a shop...).
    named_ones = [
        *[f"nwr/{key}" for key in (*POI_KEYS, "building")],
        *named_way_expressions(),
    ]
    run_osmium(
        "tags-filter", extract, "nwr/name", *found_alone, "-o", used, "--overwrite"
    )
    run_osmium(
        "tags-filter", used, *found_alone, *named_ones, "-o", kept, "--overwrite"
    )
    run_osmium(
        "export", kept, "-f", "geojsonseq", "-a", "type,id",
        "-x", "print_record_separator=false", "-o", lines, "--overwrite",
    )  # fmt: skip
    return kept, lines


def write_line_rows(lines: Path, rows: Path) -> None:
    """The cut's objects as rows, in one read: those the fork uses (OBJECTS_FILE: its
    id "w4487769", name, what it is "{building,poi}", its site's key, tags and shape),
    the search's named pieces (NAMED_WAYS_FILE: named_way_row's) and its markers and
    numbered ways (MARKERS_FILE: marker_row's)."""
    with (
        row_writer(rows / OBJECTS_FILE, "wt") as objects,
        row_writer(rows / NAMED_WAYS_FILE, "wt") as named_ways,
        row_writer(rows / MARKERS_FILE, "wt") as markers,
    ):
        for osm_id, tags, geometry in features(lines):
            found = what_it_is(tags, geometry["type"])
            if found:
                objects.writerow(object_row(osm_id, tags, found, json.dumps(geometry)))
            kind = named_way_kind(tags, geometry["type"])
            if kind:
                named_ways.writerow(
                    named_way_row(osm_id, tags, kind, json.dumps(geometry))
                )
            marker = marker_kind(tags, geometry["type"])
            if marker:
                markers.writerow(marker_row(osm_id, tags, marker, json.dumps(geometry)))


def features(lines: Path) -> Iterator[tuple[str, dict[str, str], dict]]:
    """Each object of the cut (GeoJSON, a feature a line): its id, tags, geometry."""
    with lines.open(encoding="utf-8") as f:
        for line in f:
            feature = json.loads(line)
            tags = feature["properties"]
            osm_id = tags.pop("@type")[0] + str(tags.pop("@id"))
            yield osm_id, tags, feature["geometry"]


def group_object_rows(relations: Path) -> Iterator[list[str]]:
    """Each group the fork uses (osm_groups.py), as an area; its shape is made of its
    members'."""
    for osm_id, tags, _ in group_relations(relations):
        found = what_it_is(tags, "MultiPolygon")
        if found:
            yield object_row(osm_id, tags, found, "")


def object_row(
    osm_id: str, tags: dict[str, str], found: list[str], shape: str
) -> list[str]:
    """An object's row for osm_objects_load.py (shape: GeoJSON, "" for a group's, made of its
    members)."""
    return [
        osm_id,
        tags.get("name", ""),
        "{" + ",".join(found) + "}",
        (site_key(tags) or "") if "site" in found else "",
        json.dumps(without_bookkeeping(tags), ensure_ascii=False),
        shape,
    ]


def without_bookkeeping(tags: dict[str, str]) -> dict[str, str]:
    """The tags without the mappers' bookkeeping (BOOKKEEPING)."""
    still_useful = HOURS_CHECKED if "opening_hours" in tags else ()
    return {
        key: value
        for key, value in tags.items()
        if key in still_useful or not is_bookkeeping(key)
    }


def is_bookkeeping(key: str) -> bool:
    return any(key == word or key.startswith(word + ":") for word in BOOKKEEPING)


def write_rows(file: Path, rows: Iterator[list[str]] | list[list[str]]) -> None:
    """Rows into a compressed CSV file (fast to write: kept for one build to the next)."""
    with row_writer(file, "wt") as writer:
        writer.writerows(rows)


def append_rows(file: Path, rows: Iterator[list[str]]) -> None:
    """Rows added at the end of a compressed CSV file."""
    with row_writer(file, "at") as writer:
        writer.writerows(rows)


@contextmanager
def row_writer(file: Path, mode: Literal["wt", "at"]) -> Iterator[Any]:
    """A CSV writer into a compressed file, opened in `mode` ("wt", "at")."""
    with gzip.open(file, mode, encoding="utf-8", newline="", compresslevel=1) as f:
        yield csv.writer(f)


if __name__ == "__main__":
    main()
