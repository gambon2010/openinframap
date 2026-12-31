#!/usr/bin/env bash
set -euo pipefail

# ---------------------------------------------------------------------------
# start.sh — start everything and open the map. No questions asked.
#
#   bash scripts/start.sh
#
# Starts the database, Tegola, the backend and the gate (Docker), opens the frontend
# in its own terminal window, and opens the map (http://localhost:5173, which asks for a
# login) once it's up. From the network: https://localhost:8800, the gate.
# Anything already running is left alone. Needs a database built by
# scripts/launch.sh (first-time setup) or scripts/build-region.sh. If the
# region's export in data/map/exports/ is out of date, it's exported again.
# ---------------------------------------------------------------------------

# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"
cd "$REPO_ROOT"

require_docker

section "Starting the database and tile server..."
db_volume_exists || die "There's no map database yet. Run the first-time setup: bash scripts/launch.sh"
start_db
REGION=$(build_info region_name)
[[ -n "$REGION" ]] || die "The map database was never finished. Build it with: bash scripts/build-region.sh"
ok "Map database: $REGION (OSM data as of $(build_info osm_timestamp))"
up_services tegola
ok "Tile server running on http://localhost:$TEGOLA_PORT"
REGION_ID=$(build_info region_id)
# The imagery list (and its credits) for the frontend, kept up to date.
select_satellite

section "Starting the app..."
if ! start_app; then
    warn "Couldn't open a terminal window automatically (no supported terminal found)."
    echo ""
    print_manual_start
fi
# The map is up: bring what's out of date up to date meanwhile.
update_wiki_pages
reexport_if_outdated
echo ""
info "Stop the database and tile server with: docker compose stop"
