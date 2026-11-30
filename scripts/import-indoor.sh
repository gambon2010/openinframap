#!/usr/bin/env bash
set -euo pipefail

# ---------------------------------------------------------------------------
# import-indoor.sh — read buildings' interiors again, from the objects the build read
# (osm_object: scripts/osm_objects.py), into the database already built
# (build-region.sh does it itself), e.g. after a change in what's kept
# (scripts/indoor.py, web-backend/src/fork/indoor/). A new extract: build again.
#
#   bash scripts/import-indoor.sh
#
# About ten minutes for France. The map shows them once Tegola drops its cached
# tiles: it's restarted at the end.
# ---------------------------------------------------------------------------

# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"
cd "$REPO_ROOT"

run_schema indoor
run_with_timer "Reading buildings' interiors" import_indoor
up_services --force-recreate tegola
ok "Interiors read; tile server restarted"
