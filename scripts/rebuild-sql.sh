#!/usr/bin/env bash
set -euo pipefail

# ---------------------------------------------------------------------------
# rebuild-sql.sh — run the fork's SQL steps again on the database already built,
# after a change in them (schema/fork/: the sites, places, search, grid...), without
# a full build: no download, no wipe, no import, no loaders. Then the search's
# indexes, the tower numbers, the tile server, the export.
#
#   bash scripts/rebuild-sql.sh
#
# About 15 minutes for France (a full build: about 2 hours). Refused when the
# imported data itself would change (imposm's mapping or the fork's loaders: a full
# build, bash scripts/build-region.sh).
# ---------------------------------------------------------------------------

# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"
cd "$REPO_ROOT"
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
# The fork's (schema/fork/); upstream's views.sql and stats.sql are made once, with
# the import (they can't run twice, and the fork doesn't change them).
run_schema distances osm-objects places site-rules \
    site-overrides-named site-overrides-unnamed site-overrides-closed site-overrides-not-military site-overrides-likely site-overrides \
    site-kinds sites site-parts site-points grid tower-numbers indoor
run_with_timer "Creating search indexes" create_search_indexes
run_with_timer "Numbering towers along their lines" number_towers
run_schema extra search poi search-places search-markers military-units landmarks
# With the country boundaries only (import_eez: a build without them has none).
if [[ "$(db_query "SELECT to_regclass('countries.country_eez') IS NOT NULL")" == t ]]; then
    run_schema eez
fi
run_schema local-stats
db_psql -c "UPDATE oim_build_info SET value = '$(schema_hash)' WHERE key = 'schema_hash';
            UPDATE oim_build_info SET value = '$(git rev-parse --short HEAD 2>/dev/null || echo unknown)' WHERE key = 'git_commit';"
up_services --force-recreate tegola
ok "SQL steps run again in $(duration $((SECONDS - START))); tile server restarted"
reexport_if_outdated
