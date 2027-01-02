# shellcheck shell=bash
# ---------------------------------------------------------------------------
# Shared helpers for scripts/*.sh. Source it, don't run it. The paths and colours
# are here; the helpers are in the files below, by theme.
# ---------------------------------------------------------------------------

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# data/ in parts (the same as scripts/data_folders.py and the backend's
# src/fork/paths.py: scripts/tests/test_one_source.py checks they agree):
#   map/        what the app needs: copied to a drive, only read when running
#   local/      this installation's own: never overwritten by an update (run.sh keeps
#               it on the computer instead, not on the drive: OIM_LOCAL_DIR)
#   sources/    what the map is made from: never deleted without asking (the next
#               rebuild needs it; some of it takes days to download again)
#   cache/      made here from the sources: can be deleted any time (only costs time)
#   installers/ Docker and the development tools, for computers without the internet
DATA_DIR="$REPO_ROOT/data"
MAP_DIR="$DATA_DIR/map"
LOCAL_DIR="${OIM_LOCAL_DIR:-$DATA_DIR/local}"
# Long jobs' logs (the offline maps a build starts in the background...).
LOGS_DIR="$LOCAL_DIR/logs"
SOURCES_DIR="$DATA_DIR/sources"
CACHE_DIR="$DATA_DIR/cache"
INSTALLERS_DIR="$DATA_DIR/installers"
OSM_DIR="$SOURCES_DIR/osm"
# What's made from an OpenStreetMap extract, kept for the next build.
OSM_CACHE_DIR="$CACHE_DIR/osm"
EEZ_DIR="$SOURCES_DIR/eez"
EEZ_NAME="EEZ_land_union_v4_202410"
EEZ_ZIP="$EEZ_DIR/$EEZ_NAME.zip"
EEZ_DOWNLOAD_URL="https://marineregions.org/download_file.php?name=$EEZ_NAME.zip"
EEZ_INFO_URL="https://marineregions.org/sources.php#unioneezcountry"
BUILD_LOG="$LOGS_DIR/build-history.log"
# Offline maps: background maps (<area>.pmtiles), terrain and satellite imagery
# (<area>.sat-*.pmtiles), all served by the backend.
OFFLINE_MAPS_DIR="$MAP_DIR/offline-maps"
# The Wikidata cache for offline popups (scripts/fetch_images.py).
IMAGES_DIR="$MAP_DIR/images"
WIKIDATA_JSON_DIR="$MAP_DIR/wikidata_json"
# Satellite images of chosen places by date, which the backend downloads itself.
SATELLITE_DATES_DIR="$MAP_DIR/satellite-dates"
# The heights of trees and buildings around the radios placed, made by the backend.
RADIO_DIR="$MAP_DIR/radio"
# Which things have a page in the wiki files kept here (scripts/wiki_pages.py).
WIKI_DIR="$MAP_DIR/wiki"
# Those files on an external drive, and the Kiwix server showing them there.
DRIVE_WIKI_DIR="$DATA_DIR/wiki"
WIKI_PORT=8094
WIKI_VERSION=4.0.0
export WIKI_IMAGE="ghcr.io/kiwix/kiwix-serve:$WIKI_VERSION"
WIKI_IMAGE_TAR="$INSTALLERS_DIR/docker/kiwix-serve-$WIKI_VERSION.tar.gz"
# The gate's https certificate (gate/10-certificate.sh).
GATE_CERT_DIR="$LOCAL_DIR/gate"
# Which installation this is, for the changes made to My layers here (the backend's
# src/fork/userdata/installation.py).
INSTALLATION_DIR="$LOCAL_DIR/installation"
# The services' ports on this computer (docker-compose.override.yml's: a test
# checks they agree, with the gate's and the frontend's too).
TEGOLA_PORT=7800
BACKEND_PORT=8001
WEB_ENV="$REPO_ROOT/web/.env"
# Ready-made databases made by scripts/export-db.sh, imported by import-db.sh.
EXPORTS_DIR="$MAP_DIR/exports"
DOCKER_IMAGES_TAR="$EXPORTS_DIR/docker-images.tar.gz"
# Extra data (scripts/extra_data.py) saved before a rebuild wipes the database,
# one file per region: data/sources/extra/<region>.extra.dump (+ .json).
EXTRA_DIR="$SOURCES_DIR/extra"
DB_USER=osm
DB_NAME=osm

# Set to 1 (e.g. via --yes) to accept the default answer of every prompt.
ASSUME_YES="${ASSUME_YES:-0}"

if [[ -t 1 ]]; then
    BOLD=$'\e[1m'; DIM=$'\e[2m'; RED=$'\e[31m'; GREEN=$'\e[32m'; YELLOW=$'\e[33m'; RESET=$'\e[0m'
else
    BOLD=""; DIM=""; RED=""; GREEN=""; YELLOW=""; RESET=""
fi

# shellcheck source=lib/ui.sh
source "$REPO_ROOT/scripts/lib/ui.sh"
# shellcheck source=lib/net.sh
source "$REPO_ROOT/scripts/lib/net.sh"
# shellcheck source=lib/python.sh
source "$REPO_ROOT/scripts/lib/python.sh"
# shellcheck source=lib/json.sh
source "$REPO_ROOT/scripts/lib/json.sh"
# shellcheck source=lib/docker.sh
source "$REPO_ROOT/scripts/lib/docker.sh"
# shellcheck source=lib/stamps.sh
source "$REPO_ROOT/scripts/lib/stamps.sh"
# shellcheck source=lib/db.sh
source "$REPO_ROOT/scripts/lib/db.sh"
# shellcheck source=lib/tiles.sh
source "$REPO_ROOT/scripts/lib/tiles.sh"
# shellcheck source=lib/data-folders.sh
source "$REPO_ROOT/scripts/lib/data-folders.sh"
# shellcheck source=lib/eez.sh
source "$REPO_ROOT/scripts/lib/eez.sh"
# shellcheck source=lib/extra.sh
source "$REPO_ROOT/scripts/lib/extra.sh"
# shellcheck source=lib/restore.sh
source "$REPO_ROOT/scripts/lib/restore.sh"
# shellcheck source=lib/images.sh
source "$REPO_ROOT/scripts/lib/images.sh"
# shellcheck source=lib/userdata.sh
source "$REPO_ROOT/scripts/lib/userdata.sh"
# shellcheck source=lib/exports.sh
source "$REPO_ROOT/scripts/lib/exports.sh"
# shellcheck source=lib/app.sh
source "$REPO_ROOT/scripts/lib/app.sh"
# shellcheck source=lib/basemap.sh
source "$REPO_ROOT/scripts/lib/basemap.sh"
# shellcheck source=lib/geofabrik.sh
source "$REPO_ROOT/scripts/lib/geofabrik.sh"
# shellcheck source=lib/offline-maps.sh
source "$REPO_ROOT/scripts/lib/offline-maps.sh"
