#!/usr/bin/env bash
set -euo pipefail

# ---------------------------------------------------------------------------
# import-db.sh — load a ready-made export instead of building from scratch
#
#   bash scripts/import-db.sh data/map/exports/russia.oimdb
#
# Exports are made by scripts/export-db.sh. build-region.sh and launch.sh list
# the ones in data/map/exports/ and call this script, so you rarely run it directly.
# Works without internet access if data/map/exports/docker-images.tar.gz is there.
#
#   --yes, -y   don't ask before replacing the current database
# ---------------------------------------------------------------------------

# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"
cd "$REPO_ROOT"

DUMP=""
while [[ $# -gt 0 ]]; do
    case "$1" in
        --yes|-y)  ASSUME_YES=1; shift ;;
        -h|--help) sed -n '4,13p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        -*)        die "Unknown option: $1" ;;
        *)         DUMP="$1"; shift ;;
    esac
done
[[ -n "$DUMP" ]] || die "Usage: bash scripts/import-db.sh data/map/exports/<region>.oimdb"
DUMP="${DUMP%.json}"; DUMP="${DUMP%.oimdb}.oimdb"
MANIFEST="${DUMP%.oimdb}.json"
[[ -f "$DUMP" ]] || die "Export not found: $DUMP"
[[ -f "$MANIFEST" ]] || die "The export's description is missing: $MANIFEST"

REGION_ID=$(json_get "$MANIFEST" region_id)
REGION_NAME=$(json_get "$MANIFEST" region_name)
OSM_TIMESTAMP=$(json_get "$MANIFEST" osm_timestamp)

banner "import a ready-made database"
section "Importing $REGION_NAME"
info "OSM data as of $OSM_TIMESTAMP, exported $(json_get "$MANIFEST" exported_at)"
EXTRA_DESC=$(json_get "$MANIFEST" extra_data)
[[ -n "$EXTRA_DESC" ]] && info "With extra data (not from OSM): $EXTRA_DESC"
info "$(human_size "$(stat -c%s "$DUMP")") — $DUMP"

require_docker

# ---------------------------------------------------------------------------
# Docker images — load them from the export folder when they're missing
# (e.g. on a computer without internet access). This has to
# happen before anything starts a container, or Docker tries to download them.
# ---------------------------------------------------------------------------
if ! has_images && [[ -f "$DOCKER_IMAGES_TAR" ]]; then
    run_with_timer "Loading Docker images from data/map/exports/" unpack_images
fi

# A different import mapping or views means the export doesn't match this code.
EXPORT_HASH=$(json_get "$MANIFEST" schema_hash)
if [[ -n "$EXPORT_HASH" && "$EXPORT_HASH" != "$(schema_hash)" ]]; then
    warn "This export was made with a different version of the project (commit"
    warn "$(json_get "$MANIFEST" git_commit)): map layers added since are missing from it, and the"
    warn "map may not start. Rebuild the region (or export it again where it was made)."
    ask_yes_no "Import it anyway?" n || die "Aborted — nothing was changed."
fi

if db_volume_exists; then
    start_db
    EXISTING=$(build_info region_name)
    info "This replaces your current database${EXISTING:+ ($EXISTING)}."
    ask_yes_no "Continue?" y || die "Aborted — nothing was changed."
fi

START=$SECONDS

log_build "$REGION_ID  import started from $(basename "$DUMP")"
trap 'status=$?; [[ "$status" == 0 ]] || log_build "$REGION_ID  import FAILED (exit $status)"' EXIT
restore_export "$DUMP"
restart_map_services
select_basemap
select_satellite

TOOK=$(duration $((SECONDS - START)))
log_build "$REGION_ID  imported in $TOOK (OSM data as of $OSM_TIMESTAMP)"
done_banner "$REGION_NAME is imported"
info "Took $TOOK."
info "Start the app with: bash scripts/start.sh"
