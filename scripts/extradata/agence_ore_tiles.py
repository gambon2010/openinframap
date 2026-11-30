"""Fork: extra data (agence_ore.py): Agence ORE's lines and gas pipes kept out of the
database. Each part (a dataset: aerial or underground, HTA or BT lines, gas pipes),
once deduplicated against OpenStreetMap, is written to a compressed file in
data/local/extra/agence-ore/ (GeoJSON lines, with the fields the map reads: this
installation's own, as downloading them again takes 3 to 4 hours)
and emptied from its working table; the tile file the map draws them from,
data/map/offline-maps/fr-agence-ore.pmtiles, is made from every kept part by
tippecanoe (Docker service "tippecanoe"), zoom 10 to 14, the layers named as Tegola's
were (extra_power_line, extra_pipeline). France: 1.1 GB kept, a 970 MB tile file
(5 minutes), instead of 5.5 GB in the database (docs/plans/archive/data-sources.md, step 6)."""

from __future__ import annotations

import gzip
import json
import sys
from pathlib import Path

from data_folders import DATA_DIR, LOCAL_DIR, OFFLINE_MAPS_DIR
from offline_maps import docker

KEPT_DIR = LOCAL_DIR / "extra" / "agence-ore"
# The kept parts' feature counts (part name to count): the menu's counts.
COUNTS = KEPT_DIR / "counts.json"
TILES = OFFLINE_MAPS_DIR / "fr-agence-ore.pmtiles"
MOUNT = "/w"
# Zooms: the lines from 10 (BT from 13, as Tegola drew them), the pipes from 12; the
# zoom 14 tiles hold every line, at tippecanoe's default detail (about 0.6 m there:
# a copy's shape is joined from them).
MINZOOM, MAXZOOM = 10, 14
BT_MINZOOM = 13
PIPE_MINZOOM = 12

# COPY's options that pass each line through as it is: CSV with a quote and a
# delimiter no GeoJSON holds (the text format would double JSON's backslashes).
AS_IS = "WITH (FORMAT csv, QUOTE e'\\x01', DELIMITER e'\\x02')"

# A part's rows as GeoJSON lines, as the map reads them (Tegola's fields before).
LINES_AS_FEATURES = f"""
    SELECT json_build_object('type', 'Feature', 'id', id,
             'tippecanoe', json_build_object('layer', 'extra_power_line',
                 'minzoom', CASE WHEN voltage_class = 'BT' THEN {BT_MINZOOM} ELSE {MINZOOM} END),
             'properties', json_build_object('source', source, 'operator', operator,
                 'voltage_class', voltage_class,
                 -- Nominal kV, so the map draws them like OSM lines of that voltage.
                 'voltage', CASE voltage_class WHEN 'HTA' THEN 20 WHEN 'BT' THEN 0.4 END,
                 'location', location, 'updated', updated::text),
             'geometry', ST_AsGeoJSON(ST_Transform(geometry, 4326), 7)::json)
      FROM extra.power_line
     WHERE source = %s AND location = %s AND voltage_class = %s
"""
PIPES_AS_FEATURES = f"""
    SELECT json_build_object('type', 'Feature', 'id', id,
             'tippecanoe', json_build_object('layer', 'extra_pipeline', 'minzoom', {PIPE_MINZOOM}),
             'properties', json_build_object('source', source, 'operator', operator,
                 'substance', substance,
                 -- As OSM's pressure tag: published medium pressure as intermediate.
                 'pressure', CASE pressure WHEN 'Moyenne pression' THEN 'intermediate' END,
                 'pressure_published', pressure, 'usage', 'distribution',
                 'updated', updated::text),
             'geometry', ST_AsGeoJSON(ST_Transform(geometry, 4326), 7)::json)
      FROM extra.pipeline
     WHERE source = %s AND substance = 'gas'
"""


def keep_lines(cur, source: str, part: str, location: str, voltage_class: str) -> int:
    """A line dataset's rows into its kept file, then out of the working table; how many."""
    query = cur.mogrify(LINES_AS_FEATURES, (source, location, voltage_class)).decode()
    count = write_part(cur, query, part)
    cur.execute(
        "DELETE FROM extra.power_line WHERE source = %s AND location = %s AND voltage_class = %s",
        (source, location, voltage_class),
    )
    return count


def keep_pipes(cur, source: str, part: str) -> int:
    """The gas pipes into their kept file, then out of the working table; how many."""
    query = cur.mogrify(PIPES_AS_FEATURES, (source,)).decode()
    count = write_part(cur, query, part)
    cur.execute(
        "DELETE FROM extra.pipeline WHERE source = %s AND substance = 'gas'", (source,)
    )
    return count


def write_part(cur, query: str, part: str) -> int:
    """A query's GeoJSON lines into the part's kept file (whole or not at all), its
    count noted; how many."""
    KEPT_DIR.mkdir(parents=True, exist_ok=True)
    out = part_file(part)
    partial = out.with_name(f".{out.name}.partial")
    with gzip.open(partial, "wb", compresslevel=6) as f:
        cur.copy_expert(f"COPY ({query}) TO STDOUT {AS_IS}", f)
    partial.replace(out)
    count = count_lines(out)
    note_count(part, count)
    return count


def make_tiles() -> Path | None:
    """The tile file from every kept part (whole or not at all); None if none is kept."""
    parts = sorted(KEPT_DIR.glob("*.geojsonseq.gz"))
    if not parts:
        return None
    # Its extension kept: tippecanoe writes the format the output's extension names.
    partial = TILES.with_name(f".{TILES.stem}.partial{TILES.suffix}")
    args = [
        "tippecanoe",
        "--read-parallel",
        f"--minimum-zoom={MINZOOM}",
        f"--maximum-zoom={MAXZOOM}",
        # Every line in every tile: they're drawn, not a sample of them.
        "--no-feature-limit",
        "--no-tile-size-limit",
        "--force",
        f"--output={inside(partial)}",
        *[inside(part) for part in parts],
    ]
    print(
        f"Making the tile file from {len(parts)} parts (tippecanoe)...", file=sys.stderr
    )
    docker.run_service("tippecanoe", args, DATA_DIR, at=MOUNT)
    partial.replace(TILES)
    return TILES


def load_part(cur, part: str) -> None:
    """A kept part back into its working table (to deduplicate it again)."""
    cur.execute("CREATE TEMP TABLE IF NOT EXISTS kept_in (feature text)")
    cur.execute("TRUNCATE kept_in")
    with gzip.open(part_file(part), "rb") as f:
        cur.copy_expert(f"COPY kept_in FROM STDIN {AS_IS}", f)
    cur.execute(
        """INSERT INTO extra.power_line (id, source, operator, voltage_class, location, updated, geometry)
           SELECT (j ->> 'id')::bigint, p ->> 'source', p ->> 'operator', p ->> 'voltage_class',
                  p ->> 'location', (p ->> 'updated')::date,
                  ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(j -> 'geometry'), 4326), 3857)
             FROM (SELECT feature::jsonb AS j FROM kept_in) AS k, LATERAL (SELECT j -> 'properties' AS p) AS q
            WHERE j -> 'tippecanoe' ->> 'layer' = 'extra_power_line'"""
    )
    cur.execute(
        """INSERT INTO extra.pipeline (id, source, operator, substance, pressure, updated, geometry)
           SELECT (j ->> 'id')::bigint, p ->> 'source', p ->> 'operator', p ->> 'substance',
                  p ->> 'pressure_published', (p ->> 'updated')::date,
                  ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(j -> 'geometry'), 4326), 3857)
             FROM (SELECT feature::jsonb AS j FROM kept_in) AS k, LATERAL (SELECT j -> 'properties' AS p) AS q
            WHERE j -> 'tippecanoe' ->> 'layer' = 'extra_pipeline'"""
    )


def forget() -> None:
    """Every kept part, their counts and the tile file, deleted (the source removed)."""
    for path in [*KEPT_DIR.glob("*.geojsonseq.gz"), COUNTS, TILES]:
        path.unlink(missing_ok=True)


def kept_parts() -> list[str]:
    """The parts kept, by name (their datasets')."""
    return sorted(
        path.name.removesuffix(".geojsonseq.gz")
        for path in KEPT_DIR.glob("*.geojsonseq.gz")
    )


def kept_count() -> int:
    """Every kept part's features, in all."""
    return sum(read_counts().values())


def part_file(part: str) -> Path:
    return KEPT_DIR / f"{part}.geojsonseq.gz"


def count_lines(path: Path) -> int:
    with gzip.open(path, "rb") as f:
        return sum(1 for _ in f)


def note_count(part: str, count: int) -> None:
    counts = read_counts()
    counts[part] = count
    COUNTS.write_text(json.dumps(counts, indent=2, sort_keys=True) + "\n")


def read_counts() -> dict[str, int]:
    try:
        return {str(k): int(v) for k, v in json.loads(COUNTS.read_text()).items()}
    except FileNotFoundError:
        # Nothing kept yet.
        return {}


def inside(path: Path) -> str:
    """A path under data/ as the container sees it."""
    return f"{MOUNT}/{path.resolve().relative_to(DATA_DIR.resolve())}"
