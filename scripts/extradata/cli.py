"""Fork: extra data (scripts/extra_data.py): the command line (list, import, remove)."""

import argparse
import json
import sys
import time
from collections.abc import Iterable

import psycopg2
import psycopg2.extras

from database import DEFAULT_URL

from . import SOURCES
from .anfr import AnfrRadioSites
from .base import (
    FEATURE_COUNT,
    REPO_ROOT,
    Source,
    region_geojson,
    region_geometry,
    remove_osm_duplicates,
)
from .checked import all_checked, checked_stamp, note_checked
from .communes import FrenchCommunes
from .depots import FrenchDepots
from .finess import Finess
from .fuel_stations import FuelStations
from .georisques_icpe import GeorisquesICPE
from .sirene import SireneCompanies


def ensure_schema(cur) -> None:
    cur.execute((REPO_ROOT / "schema" / "fork" / "extra.sql").read_text())


def applicable(cur) -> list[tuple[Source, list[str]]]:
    region, _ = region_geojson(cur)
    # Features are clipped to the region: a source's areas can reach well beyond it.
    cur.execute("CREATE TEMP TABLE IF NOT EXISTS extra_region (geom geometry)")
    cur.execute("TRUNCATE extra_region")
    cur.execute(
        """INSERT INTO extra_region
           SELECT ST_Subdivide(ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326), 3857), 128)""",
        (region,),
    )
    cur.execute(
        "CREATE INDEX IF NOT EXISTS extra_region_geom ON extra_region USING gist (geom)"
    )
    cur.execute("ANALYZE extra_region")
    result = []
    for source in SOURCES.values():
        areas = source.areas(cur, region)
        if areas:
            result.append((source, areas))
    return result


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Import infrastructure data from outside OpenStreetMap."
    )
    parser.add_argument("--db-url", default=DEFAULT_URL)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser(
        "list", help="sources covering the built region, with estimated sizes"
    )
    imp = sub.add_parser(
        "import", help="import sources (all applicable ones by default)"
    )
    imp.add_argument("sources", nargs="*")
    imp.add_argument(
        "--refresh",
        action="store_true",
        help="download again rather than reuse earlier downloads (data/downloads/extra/)",
    )
    imp.add_argument(
        "--choose",
        metavar="KEY[,KEY...]",
        help="only these choices (as `offer` lists them), e.g. --choose gas,icpe",
    )
    imp.add_argument(
        "--only",
        nargs="+",
        metavar="WORD",
        help="only the datasets whose name contains one of these words, e.g. --only gaz",
    )
    dedupe = sub.add_parser(
        "dedupe",
        help="delete imported features OpenStreetMap already has (import does it as it goes);"
        " skipped when they were checked against this OpenStreetMap data already",
    )
    dedupe.add_argument("--again", action="store_true", help="check even if they were")
    rem = sub.add_parser("remove", help="remove an imported source")
    rem.add_argument("source")
    off = sub.add_parser(
        "offer",
        help="before a build (no database needed): sources that may cover a Geofabrik region."
        " Exit 0: some, 1: none, 2: unknown region",
    )
    off.add_argument("--region-id", required=True)
    return parser.parse_args()


def command_offer(args) -> None:
    """One line per choice: key <tab> label <tab> cost (build-region.sh reads them)."""
    region = region_geometry(args.region_id)
    if region is None:
        sys.exit(2)
    found = False
    for source in SOURCES.values():
        for key, label, cost in source.offer(region):
            print(f"{key}\t{label}\t{cost}")
            found = True
    sys.exit(0 if found else 1)


def has_search(cur) -> bool:
    """Whether the search is built (a build makes it after the extra data)."""
    cur.execute("SELECT to_regclass('search_feature') IS NOT NULL")
    return cur.fetchone()[0]


def refresh_made(conn, cur, source_ids: Iterable[str]) -> None:
    """What's made from the extra data, made again: the tables of these sources, then
    the search box's, which reads them too (made anew: a table it reads may be)."""
    searchable = has_search(cur)
    refresh_made_from(conn, cur, source_ids)
    if searchable:
        run_schema_files(conn, cur, "Search", ["search.sql"])


def run_schema_files(conn, cur, what: str, files: list[str]) -> None:
    started = time.monotonic()
    for file in files:
        cur.execute((REPO_ROOT / "schema" / "fork" / file).read_text())
        # A file run for two sources makes its temporary tables twice.
        cur.execute("DISCARD TEMP")
    conn.commit()
    print(f"{what} updated ({time.monotonic() - started:.0f} s).", flush=True)


# The tables made from a source's data, by its id: what each is, its table and the files of
# schema/fork/ that make it. The streets, waters and peaks the search finds are placed
# in their commune; a tall tower may be the ANFR's; a depot has its company's activity; a
# register's entry is about a depot or another place.
DEPOTS = ("Depots", "depot", ["depots.sql", "smaller-depots.sql", "site-records.sql"])
OFFICIAL_SITES = (
    "Official lists' places",
    "official_sign",
    ["official-ties.sql", "official-sites.sql", "site-records.sql"],
)
MADE_FROM = {
    FrenchCommunes.id: (
        "Streets' communes",
        "search_place_more",
        ["search-places.sql"],
    ),
    AnfrRadioSites.id: ("Landmarks", "landmark", ["landmarks.sql"]),
    FrenchDepots.id: DEPOTS,
    SireneCompanies.id: DEPOTS,
    Finess.id: OFFICIAL_SITES,
    FuelStations.id: OFFICIAL_SITES,
    GeorisquesICPE.id: ("Registers' entries", "site_record", ["site-records.sql"]),
}


def refresh_made_from(conn, cur, source_ids: Iterable[str]) -> None:
    """The tables made from these sources' data, made again, each once."""
    made = {
        MADE_FROM[source_id][0]: MADE_FROM[source_id]
        for source_id in source_ids
        if source_id in MADE_FROM
    }
    for what, table, files in made.values():
        cur.execute("SELECT to_regclass(%s) IS NOT NULL", (table,))
        if cur.fetchone()[0]:  # else not built yet: the build makes it after
            run_schema_files(conn, cur, what, files)


def total_duplicates(cur, source_id: str) -> None:
    """A source's features found in OpenStreetMap, in all (from its per-dataset counts)."""
    cur.execute(
        """UPDATE extra.source
              SET osm_duplicates = (SELECT coalesce(sum(value::int), 0) FROM jsonb_each_text(duplicates))
            WHERE source = %s""",
        (source_id,),
    )


def command_dedupe(conn, cur, again: bool) -> None:
    stamp = checked_stamp(cur)
    if stamp and not again and all_checked(cur, stamp):
        print(
            "Already checked against this OpenStreetMap data (--again to check anyway)."
        )
        return
    cur.execute("SELECT source FROM extra.source ORDER BY source")
    for (source_id,) in cur.fetchall():
        source = SOURCES[source_id]
        kept = source.restore_kept(cur)
        total = 0
        cur.execute(
            "SELECT DISTINCT location, voltage_class FROM extra.power_line WHERE source = %s ORDER BY 1, 2",
            (source_id,),
        )
        parts = [("line", location, cls) for location, cls in cur.fetchall()] + [
            ("substation", None, None),
            ("pipeline", None, None),
            ("icpe", None, None),
        ]
        for table, location, cls in parts:
            started = time.monotonic()
            removed = remove_osm_duplicates(cur, source_id, table, location, cls)
            conn.commit()
            total += removed
            what = f"{location} {cls} lines" if table == "line" else table + "s"
            print(
                f"{source_id}: {what}: removed {removed} already in OpenStreetMap ({time.monotonic() - started:.0f} s)",
                flush=True,
            )
        cur.execute(
            f"""UPDATE extra.source
                   SET duplicates = coalesce(duplicates, '{{}}') || jsonb_build_object('dedupe ' || to_char(now(), 'YYYY-MM-DD HH24:MI'), %s),
                       features = {FEATURE_COUNT}
                 WHERE source = %s""",
            (total, source_id),
        )
        source.keep_again(cur, kept)
        note_checked(cur, source_id, stamp)
        total_duplicates(cur, source_id)
        conn.commit()
        print(f"{source_id}: {total} removed in all.")
    refresh_made(conn, cur, [])
    print("Refresh the tile server: docker compose up -d --force-recreate tegola")


def command_remove(conn, cur, source_id: str) -> None:
    SOURCES[source_id].forget_kept(cur)
    cur.execute("DELETE FROM extra.source WHERE source = %s", (source_id,))
    conn.commit()
    print(f"Removed {source_id} ({cur.rowcount} source).")
    refresh_made(conn, cur, [source_id])


def command_list(sources, region_name: str) -> None:
    if not sources:
        print(f"No extra data sources cover {region_name}.")
    for source, areas in sources:
        print(
            f"{source.id}\t{source.name}\t{len(areas)} area(s): {', '.join(areas)}\t~{source.estimate(areas)} features before clipping to the region"
        )


def wanted_sources(args, sources) -> tuple[set[str], list[str] | None]:
    """The sources to import (asked for, else all that cover the region) and the
    words their datasets' names must have (--only; --choose sets them)."""
    wanted = set(args.sources) or {s.id for s, _ in sources}
    only = args.only
    if args.choose:
        # Choices name datasets of one or more sources: import those sources, only
        # their chosen datasets.
        chosen = {c.strip() for c in args.choose.split(",") if c.strip()}
        known = {key for s in SOURCES.values() for key in s.CHOICES}
        if chosen - known:
            sys.exit(
                f"Unknown choice(s): {', '.join(sorted(chosen - known))}. Known: {', '.join(sorted(known))}"
            )
        wanted &= {s.id for s in SOURCES.values() if chosen & set(s.CHOICES)}
        only = [
            w
            for s in SOURCES.values()
            for key, (_, words) in s.CHOICES.items()
            if key in chosen
            for w in words
        ]
    unknown = wanted - set(SOURCES)
    if unknown:
        sys.exit(
            f"Unknown source(s): {', '.join(sorted(unknown))}. Known: {', '.join(SOURCES)}"
        )
    return wanted, only


def import_source(
    conn, cur, source: Source, areas: list[str], refresh: bool, only: list[str] | None
) -> int:
    """A source's description, then its data, replaced dataset by dataset (run())."""
    cur.execute(
        """INSERT INTO extra.source (source, name, country, licence, attribution, url, area)
           VALUES (%s, %s, %s, %s, %s, %s, %s)
           ON CONFLICT (source) DO UPDATE SET name = EXCLUDED.name, country = EXCLUDED.country,
               licence = EXCLUDED.licence, attribution = EXCLUDED.attribution, url = EXCLUDED.url,
               area = EXCLUDED.area, features = NULL""",
        (
            source.id,
            source.name,
            source.country,
            source.licence,
            source.attribution,
            source.url,
            ", ".join(areas),
        ),
    )
    source.refresh = refresh
    source.duplicates, source.duplicates_by = 0, {}
    count = source.run(conn, cur, areas, only)
    # All of the source's features, also those of datasets not re-imported (--only).
    cur.execute(
        f"""UPDATE extra.source SET features = {FEATURE_COUNT},
               duplicates = CASE WHEN %s THEN coalesce(duplicates, '{{}}') ELSE '{{}}' END || %s::jsonb,
               imported_at = now()
            WHERE source = %s""",
        (bool(only), json.dumps(source.duplicates_by), source.id),
    )
    total_duplicates(cur, source.id)
    # Imported whole: all of it checked as it went. In part (--only): the rest as before.
    if not only:
        note_checked(cur, source.id, checked_stamp(cur))
    conn.commit()
    return count


def command_import(conn, cur, args, sources, region_name: str) -> None:
    wanted, only = wanted_sources(args, sources)
    for source, areas in sources:
        if source.id not in wanted:
            continue
        print(
            f"Importing {source.name} for {region_name} ({len(areas)} area(s): {', '.join(areas)})"
        )
        count = import_source(conn, cur, source, areas, args.refresh, only)
        print(f"  {count} features imported.")
    for name in wanted - {s.id for s, _ in sources}:
        print(f"{name} doesn't cover {region_name}; nothing imported.")
    refresh_made(conn, cur, wanted)
    # Tegola caches tiles up to zoom 13; recreating it drops the cache.
    print(
        "If the tile server is running, refresh it with: docker compose up -d --force-recreate tegola"
    )


def main() -> None:
    args = parse_args()
    if args.command == "offer":
        command_offer(args)
    conn = psycopg2.connect(args.db_url)
    cur = conn.cursor()
    ensure_schema(cur)
    conn.commit()
    if args.command == "dedupe":
        command_dedupe(conn, cur, args.again)
    elif args.command == "remove":
        command_remove(conn, cur, args.source)
    else:
        _, region_name = region_geojson(cur)
        sources = applicable(cur)
        if args.command == "list":
            command_list(sources, region_name)
        else:
            command_import(conn, cur, args, sources, region_name)
