#!/usr/bin/env python3
"""
Fork: the fork's own OpenStreetMap objects, each once, into osm_object
(schema/fork/osm-objects.sql), replaced whole: named buildings, interiors' pieces,
named points of interest, places and critical sites, each marked with what the fork
uses it as. The rest of the fork reads them through views (osm_building_name) or
from it (indoor.py).

    uv run --project scripts scripts/osm_objects.py [--extract PBF] [--db-url URL]

Run by the region build after the import (build/steps.sh, load_osm_objects); by hand
after a new extract (the built region's, data/downloads/osm/, by default).

From the whole extract (the import's filtered one keeps infrastructure only), in two
osmium passes, as osmium keeps objects with one tag or another, never two at once
(a building and a name): the named objects, the interiors' and places' tags and the
sites' keys first (France: about 1.5 GB), then among them those with a key the fork
uses (named roads and rivers left out), each as GeoJSON; here, what each is.
"""

import argparse
import csv
import json
import shutil
import sys
from collections.abc import Iterator
from pathlib import Path

import psycopg2

# The build runs scripts isolated (python -I, lib/python.sh): Python doesn't look next
# to them for data_folders and offline_maps.
sys.path.insert(0, str(Path(__file__).resolve().parent))

from data_folders import OSM_DIR
from database import DEFAULT_URL
from offline_maps.osm_extract import built_region_extract, run_osmium
from osm_filter import load_mapping

# Where the cut's files go while it runs (removed after): beside the extracts.
WORK = OSM_DIR / "osm-objects"

# A point of interest: named, with one of these (docs/plans/poi-search.md).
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
    "ref:FR:SIRET",
    "ref:FR:SIREN",
    "ref:FR:NAF",
)
# What needs an object's shape (its outline or line): the interiors' pieces, places
# and sites; a building's outline comes from the background map, a point of
# interest's point is enough.
SHAPED = ("indoor", "place", "site")
# osmium's geometry types that are areas.
AREAS = ("Polygon", "MultiPolygon")


def main() -> None:
    args = parse_args()
    connection = psycopg2.connect(args.db_url)
    extract = args.extract or built_region_extract(connection)
    rules = Rules.from_imposm_mapping()
    try:
        lines = cut_objects(extract, rules, WORK)
        count = load_objects(
            connection, object_rows(lines, rules), WORK / "objects.csv"
        )
    finally:
        shutil.rmtree(WORK, ignore_errors=True)
    if not args.no_search:
        refresh_search(connection)
    print(f"{count:,} OpenStreetMap objects.")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--db-url", default=DEFAULT_URL)
    parser.add_argument(
        "--extract", type=Path, help="an OpenStreetMap extract (.osm.pbf)"
    )
    parser.add_argument(
        "--no-search",
        action="store_true",
        help="leave the search's table as it is (the build makes it next)",
    )
    return parser.parse_args()


class Rules:
    """What makes an object a site or a place: the imposm mapping's (imposm/sites.py,
    places.py), so both agree: for each, the key's values (None: any), for points
    and for areas."""

    def __init__(self, tables: dict) -> None:
        self.site_points, self.site_areas = mappings(tables["site"])
        self.place_points, self.place_areas = mappings(tables["place"])

    @classmethod
    def from_imposm_mapping(cls) -> "Rules":
        return cls(load_mapping()["tables"])

    def expressions(self) -> list[str]:
        """osmium's tags-filter expressions finding every site and place: a key with
        its values ("nwr/landuse=landfill,military,port"), or a key alone (any value)."""
        values: dict[str, set[str] | None] = {}
        for mapping in (
            self.site_points,
            self.site_areas,
            self.place_points,
            self.place_areas,
        ):
            for key, wanted in mapping.items():
                known = values.get(key, set())
                values[key] = (
                    None if wanted is None or known is None else known | wanted
                )
        return [
            f"nwr/{key}" if wanted is None else f"nwr/{key}={','.join(sorted(wanted))}"
            for key, wanted in sorted(values.items())
        ]


def mappings(
    table: dict,
) -> tuple[dict[str, set[str] | None], dict[str, set[str] | None]]:
    """An imposm table's keys and values for points and for areas."""
    by_type = table.get("type_mappings") or {table["type"]: table["mapping"]}
    points: dict[str, set[str] | None] = {}
    areas: dict[str, set[str] | None] = {}
    for geometry_type, mapping in by_type.items():
        found = points if geometry_type in ("point", "points") else areas
        for key, values in mapping.items():
            found[key] = None if "__any__" in values else set(values)
    return points, areas


def matches(tags: dict[str, str], mapping: dict[str, set[str] | None]) -> bool:
    """Whether a key of the mapping is there, with one of its values (or any)."""
    for key, values in mapping.items():
        value = tags.get(key)
        if value is not None and (values is None or value in values):
            return True
    return False


def what_it_is(tags: dict[str, str], geometry_type: str, rules: Rules) -> list[str]:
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
    if (is_point and matches(tags, rules.place_points)) or (
        is_area and matches(tags, rules.place_areas)
    ):
        found.append("place")
    if (is_point and matches(tags, rules.site_points)) or (
        is_area and matches(tags, rules.site_areas)
    ):
        found.append("site")
    return found


def cut_objects(extract: Path, rules: Rules, work: Path) -> Path:
    """The extract's objects the fork may use as GeoJSON, one feature a line, each
    with its OpenStreetMap kind and id (@type, @id)."""
    work.mkdir(parents=True, exist_ok=True)
    used, kept, lines = (
        work / "used.osm.pbf",
        work / "kept.osm.pbf",
        work / "objects.geojsonseq",
    )
    found_alone = [*[f"nwr/{key}" for key in INDOOR_KEYS], *rules.expressions()]
    # Among the named: their keys, whatever the value (a building, a shop...).
    named_ones = [f"nwr/{key}" for key in (*POI_KEYS, "building")]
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
    return lines


def object_rows(lines: Path, rules: Rules) -> Iterator[list[str]]:
    """Each object the fork uses, as a row for load_objects: its id ("w4487769"),
    name, what it is ("{building,poi}"), tags and shape (GeoJSON)."""
    with lines.open(encoding="utf-8") as f:
        for line in f:
            feature = json.loads(line)
            tags = feature["properties"]
            osm_id = tags.pop("@type")[0] + str(tags.pop("@id"))
            found = what_it_is(tags, feature["geometry"]["type"], rules)
            if not found:
                continue
            yield [
                osm_id,
                tags.get("name", ""),
                "{" + ",".join(found) + "}",
                json.dumps(without_bookkeeping(tags), ensure_ascii=False),
                json.dumps(feature["geometry"]),
            ]


def without_bookkeeping(tags: dict[str, str]) -> dict[str, str]:
    """The tags without the mappers' bookkeeping (BOOKKEEPING)."""
    return {key: value for key, value in tags.items() if not is_bookkeeping(key)}


def is_bookkeeping(key: str) -> bool:
    return any(key == word or key.startswith(word + ":") for word in BOOKKEEPING)


def load_objects(connection, rows: Iterator[list[str]], file: Path) -> int:
    """osm_object replaced by `rows`, in one transaction, a point inside each; an object
    exported twice (a closed way as a line and an area) kept once, as an area; how
    many. Its shape kept only where something needs it (SHAPED)."""
    with file.open("w", encoding="utf-8", newline="") as f:
        csv.writer(f).writerows(rows)
    with connection, connection.cursor() as cur:
        cur.execute(
            """CREATE TEMP TABLE object_in (osm_id text, name text, "is" text[], tags jsonb, shape text)"""
        )
        with file.open(encoding="utf-8") as f:
            cur.copy_expert("COPY object_in FROM STDIN WITH (FORMAT csv)", f)
        cur.execute("TRUNCATE osm_object")
        cur.execute(
            """INSERT INTO osm_object (osm_id, name, "is", tags, point, geometry)
               SELECT DISTINCT ON (osm_id) osm_id, NULLIF(name, ''), "is", tags,
                      ST_PointOnSurface(g),
                      CASE WHEN "is" && %s THEN g END
                 FROM (SELECT *, ST_Transform(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(shape), 4326)), 3857) AS g
                         FROM object_in) AS o
                WHERE NOT ST_IsEmpty(g)
                ORDER BY osm_id, ST_Dimension(g) DESC""",
            (list(SHAPED),),
        )
        count = cur.rowcount
        cur.execute("ANALYZE osm_object")
    return count


def refresh_search(connection) -> None:
    """The search box searches buildings' names too (schema/fork/search.sql)."""
    with connection, connection.cursor() as cur:
        cur.execute("SELECT to_regclass('search_feature') IS NOT NULL")
        found = cur.fetchone()
        if found and found[0]:
            cur.execute("REFRESH MATERIALIZED VIEW search_feature")


if __name__ == "__main__":
    main()
