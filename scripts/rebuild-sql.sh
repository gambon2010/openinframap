#!/usr/bin/env bash
set -euo pipefail

# ---------------------------------------------------------------------------
# rebuild-sql.sh — run the fork's SQL steps again on the database already built,
# after a change in them (schema/fork/: the sites, places, search, grid...), without
# a full build: no download, no wipe, no import, no loaders. Then the search's
# indexes, the tower numbers, the tile server, the export.
#
#   bash scripts/rebuild-sql.sh            all the steps (about 20 minutes for France)
#   bash scripts/rebuild-sql.sh --sites    the critical sites only, and what reads them:
#                                          after a change in site-*.sql, sites.sql or official-*.sql
#                                          (about 10 minutes)
#   bash scripts/rebuild-sql.sh --objects  the fork's OpenStreetMap objects read again from
#                                          the region's extract first, after a change in
#                                          their loaders; then all the steps
#
# A full build takes about 2 hours. Refused when what imposm imports would change (its
# mapping: bash scripts/build-region.sh), or the loaders, without --objects.
# ---------------------------------------------------------------------------

# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"
cd "$REPO_ROOT"

SITES_ONLY=0
READ_OBJECTS=0
while [[ $# -gt 0 ]]; do
    case "$1" in
        --sites)   SITES_ONLY=1 ;;
        --objects) READ_OBJECTS=1 ;;
        -h|--help) sed -n '5,19p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *)         die "Unknown option: $1 (see --help)" ;;
    esac
    shift
done

# What the loaders read from the region's extract: the objects, the large buildings, the
# peaks' altitudes. The interiors are linked again after indoor.sql (run_all_steps).
read_objects() {
    run_schema osm-objects
    run_with_timer "Reading the fork's OpenStreetMap objects" load_osm_objects "$EXTRACT"
    run_with_timer "Reading the large buildings" load_large_buildings "$EXTRACT"
    run_with_timer --keep-going "Reading the peaks' missing altitudes from the terrain" read_peak_heights \
        || warn "Reading the peaks' missing altitudes failed: those peaks show without one."
}

# The fork's (schema/fork/); upstream's views.sql and stats.sql are made once, with
# the import (they can't run twice, and the fork doesn't change them).
run_all_steps() {
    run_schema distances osm-objects places "${SITE_SCHEMA_FILES[@]}" grid tower-numbers indoor
    if [[ "$READ_OBJECTS" == 1 ]]; then
        run_with_timer "Reading buildings' interiors" import_indoor "$EXTRACT"
    fi
    run_with_timer "Creating search indexes" create_search_indexes
    run_with_timer "Numbering towers along their lines" number_towers
    run_schema extra "${DEPOT_SCHEMA_FILES[@]}" "${OFFICIAL_SCHEMA_FILES[@]}" site-records search poi-families poi search-places search-markers military-units landmarks
    # With the country boundaries only (import_eez: a build without them has none).
    if [[ "$(db_query "SELECT to_regclass('countries.country_eez') IS NOT NULL")" == t ]]; then
        run_schema eez
    fi
    run_schema local-stats
}

# The critical sites, then what's made from them.
run_site_steps() {
    if [[ "$(build_info schema_hash_without_sites)" != "$(schema_hash_without_sites)" ]]; then
        die "More than the sites' SQL changed since this database was built: run all the steps (bash scripts/rebuild-sql.sh)."
    fi
    run_schema "${SITE_SCHEMA_FILES[@]}" "${OFFICIAL_SCHEMA_FILES[@]}" site-records search poi-families poi military-units
}

START=$SECONDS

start_db
built_with=$(build_info import_hash)
if [[ -z "$built_with" ]]; then
    die "This database was built before rebuild-sql.sh existed: build it once in full (bash scripts/build-region.sh)."
fi
if [[ "$READ_OBJECTS" == 1 ]]; then
    [[ "$(build_info mapping_hash)" == "$(mapping_hash)" ]] \
        || die "What imposm imports changed since this database was built: build it in full (bash scripts/build-region.sh)."
    REGION_ID=$(build_info region_id)
    EXTRACT=$(extract_file "$REGION_ID")
    [[ -f "$EXTRACT" ]] || die "The region's extract isn't here any more ($EXTRACT): build it in full (bash scripts/build-region.sh)."
elif [[ "$built_with" != "$(import_hash)" ]]; then
    die "The import changed since this database was built: read the objects again (bash scripts/rebuild-sql.sh --objects) if only the fork's loaders did, else build it in full (bash scripts/build-region.sh)."
fi

section "Running the SQL steps again..."
if [[ "$READ_OBJECTS" == 1 ]]; then read_objects; fi
if [[ "$SITES_ONLY" == 1 ]]; then run_site_steps; else run_all_steps; fi
db_psql -c "UPDATE oim_build_info SET value = '$(schema_hash)' WHERE key = 'schema_hash';
            INSERT INTO oim_build_info VALUES ('schema_hash_without_sites', '$(schema_hash_without_sites)')
                ON CONFLICT (key) DO UPDATE SET value = excluded.value;
            UPDATE oim_build_info SET value = '$(import_hash)' WHERE key = 'import_hash';
            UPDATE oim_build_info SET value = '$(git rev-parse --short HEAD 2>/dev/null || echo unknown)' WHERE key = 'git_commit';"
up_services --force-recreate tegola
ok "SQL steps run again in $(duration $((SECONDS - START))); tile server restarted"
reexport_if_outdated
