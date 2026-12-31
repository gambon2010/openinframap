#!/usr/bin/env bash
set -euo pipefail

# ---------------------------------------------------------------------------
# run.sh — run the app from this drive, without the internet
#
#   bash run.sh          start (the first time, it sets everything up)
#   bash run.sh stop     stop it, before unplugging the drive
#
# Needs only Linux (on Windows: run-on-windows.bat, which runs this). Installs Docker
# from the drive if the computer has none, loads the app and the map database into it
# the first time and after the drive is updated, then opens the map. The drive is only
# read; My layers and the accounts are kept on the computer.
#
#   --yes, -y   don't ask questions
#
# The drive is prepared by scripts/prepare-drive.sh.
# ---------------------------------------------------------------------------

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# This computer's own things (the gate's certificate, My layers' copy during an import).
export OIM_LOCAL_DIR="${OIM_LOCAL_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/openinframap}"
# shellcheck source=scripts/lib/common.sh
source "$HERE/scripts/lib/common.sh"
# shellcheck source=scripts/lib/drive.sh
source "$HERE/scripts/lib/drive.sh"
cd "$REPO_ROOT"

# A Compose project of its own: on a computer that also develops the app, its database
# is left alone.
export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-openinframap-drive}"
export COMPOSE_FILE="docker-compose.yml:docker-compose.override.yml:docker-compose.drive.yml"
# shellcheck disable=SC2034  # read by lib/docker.sh
BUILD_IMAGES=0

main() {
    local arguments=("$@") action=start
    while [[ $# -gt 0 ]]; do
        case "$1" in
            stop)      action=stop ;;
            --yes|-y)  ASSUME_YES=1 ;;
            -h|--help) sed -n '5,17p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
            *)         die "Unknown option: $1 (see --help)" ;;
        esac
        shift
    done
    [[ -f "$IMAGES_MANIFEST" ]] || die "The app isn't on this drive (data/map/exports/docker-images.*): prepare it with scripts/prepare-drive.sh."
    # The names the images were saved under.
    OIM_IMAGES=$(json_get "$IMAGES_MANIFEST" project)
    export OIM_IMAGES
    if [[ "$action" == stop ]]; then
        stop_app
    else
        start_app_from_drive "${arguments[@]}"
    fi
}

start_app_from_drive() {
    banner "from the drive"
    section "Checking this computer..."
    check_processor
    ensure_docker "$@"
    check_port_free
    ok "Docker is ready."

    section "The app and its map..."
    load_images
    import_if_needed

    section "Starting..."
    start_services
    start_wiki
    ok "The map: $APP_URL"
    info "The browser warns once about its certificate (\"Advanced\" → \"Proceed\"): it's this computer's own."
    info "Before unplugging the drive: bash run.sh stop"
    open_browser "$APP_URL"
}

stop_app() {
    docker compose --progress quiet stop </dev/null
    ok "Stopped: the drive can be unplugged. My layers and the map database stay on this computer."
}

main "$@"
