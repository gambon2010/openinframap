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
#                                          after a change in site-*.sql or sites.sql
#                                          (about 10 minutes)
#
# A full build takes about 2 hours. Refused when the imported data itself would
# change (imposm's mapping or the fork's loaders: bash scripts/build-region.sh).
# ---------------------------------------------------------------------------

# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"
cd "$REPO_ROOT"

SITES_ONLY=0
while [[ $# -gt 0 ]]; do
    case "$1" in
        --sites)   SITES_ONLY=1 ;;
        -h|--help) sed -n '5,16p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *)         die "Unknown option: $1 (see --help)" ;;
    esac
    shift
done

# The fork's (schema/fork/); upstream's views.sql and stats.sql are made once, with
# the import (they can't run twice, and the fork doesn't change them).
run_all_steps() {
    run_schema distances osm-objects places "${SITE_SCHEMA_FILES[@]}" grid tower-numbers indoor
    run_with_timer "Creating search indexes" create_search_indexes
    run_with_timer "Numbering towers along their lines" number_towers
    run_schema extra "${DEPOT_SCHEMA_FILES[@]}" site-records search poi search-places search-markers military-units landmarks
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
    run_schema "${SITE_SCHEMA_FILES[@]}" site-records search poi military-units
}

START=$SECONDS

start_db
built_with=$(build_info import_hash)
if [[ -z "$built_with" ]]; then
    die "This database was built before rebuild-sql.sh existed: build it once in full (bash scripts/build-region.sh)."
fi
if [[ "$built_with" != "$(import_hash)" ]]; then
    die "The import changed since this database was built (imposm's mapping or the fork's loaders): build it in full (bash scripts/build-region.sh)."
fi

section "Running the SQL steps again..."
if [[ "$SITES_ONLY" == 1 ]]; then run_site_steps; else run_all_steps; fi
db_psql -c "UPDATE oim_build_info SET value = '$(schema_hash)' WHERE key = 'schema_hash';
            INSERT INTO oim_build_info VALUES ('schema_hash_without_sites', '$(schema_hash_without_sites)')
                ON CONFLICT (key) DO UPDATE SET value = excluded.value;
            UPDATE oim_build_info SET value = '$(git rev-parse --short HEAD 2>/dev/null || echo unknown)' WHERE key = 'git_commit';"
up_services --force-recreate tegola
ok "SQL steps run again in $(duration $((SECONDS - START))); tile server restarted"
reexport_if_outdated
