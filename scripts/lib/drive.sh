# shellcheck shell=bash
# Running the app from an external drive, with nothing but bash on the computer: the
# steps of run.sh (Docker, the images, the database, the services).
# Sourced by run.sh.

# Docker Compose must know `!override` and `!reset` (docker-compose.drive.yml).
COMPOSE_NEEDED="2.24.4"
# What Docker's copy of the images takes once loaded, beside the database.
IMAGES_SIZE=3000000000
APP_WAIT_SECONDS=120

# --- Docker -------------------------------------------------------------------------

# Docker installed, running and allowed to this user; what's missing is put in place
# from the drive (data/installers/). A group this session doesn't have yet: the script
# starts again within it (exec).
ensure_docker() {
    if ! command -v docker >/dev/null 2>&1; then
        info "Docker isn't on this computer. It's on the drive: installing it asks for"
        info "your password, and lets your user run Docker (as good as administrator rights)."
        ask_yes_no "Install it?" y || die "Aborted: the app needs Docker."
        bash "$INSTALLERS_DIR/install-docker.sh" || die "Installing Docker failed (see above)."
        hash -r
    fi
    if ! docker info >/dev/null 2>&1; then
        start_docker_service
        docker info >/dev/null 2>&1 || use_docker_group "$@"
    fi
    ensure_compose
}

start_docker_service() {
    command -v systemctl >/dev/null 2>&1 || return 0
    systemctl is-active --quiet docker && return 0
    info "Docker isn't running: starting it (this may ask for your password)."
    sudo systemctl start docker || die "Docker didn't start. Look at: systemctl status docker"
}

# use_docker_group ARGS... — Docker runs but refuses this user: start run.sh again with
# the docker group, which a session only gets at its next login.
use_docker_group() {
    [[ -z "${OIM_DOCKER_GROUP:-}" ]] || die "Docker is installed but doesn't answer. Look at: systemctl status docker"
    if ! id -nG "$(id -un)" | grep -qw docker; then
        info "Your user may not use Docker yet. Allowing it gives this user the equivalent of"
        info "administrator rights, and asks for your password."
        ask_yes_no "Allow it?" y || die "Aborted: the app needs Docker."
        sudo usermod -aG docker "$(id -un)"
    fi
    export OIM_DOCKER_GROUP=1
    exec sg docker -c "$(printf '%q ' bash "$REPO_ROOT/run.sh" "$@")"
}

# Compose new enough, else the drive's own copy for this user (no password needed).
ensure_compose() {
    local plugins="$HOME/.docker/cli-plugins"
    compose_is_recent && return
    info "Docker Compose is missing or too old here: using the drive's."
    mkdir -p "$plugins"
    install -m 755 "$INSTALLERS_DIR/docker/linux/any-amd64/docker-compose" "$plugins/docker-compose"
    compose_is_recent || die "Docker Compose $COMPOSE_NEEDED or newer is needed, and the drive's copy doesn't run."
}

compose_is_recent() {
    local version
    version=$(docker compose version --short 2>/dev/null) || return 1
    printf '%s\n' "$COMPOSE_NEEDED" "${version#v}" | sort -V -C
}

# The images are built for one kind of processor.
check_processor() {
    local built_for machine
    built_for=$(json_get "$IMAGES_MANIFEST" architecture)
    machine=$(uname -m)
    [[ "$machine" == x86_64 ]] && machine=amd64
    [[ "$machine" == aarch64 ]] && machine=arm64
    [[ "$machine" == "$built_for" ]] \
        || die "This drive's app is for $built_for processors; this computer's is $machine."
}

# --- The map database ---------------------------------------------------------------

# import_if_needed — the drive's export into the computer's database, unless it holds
# that very one already. My layers and accounts stay the computer's.
import_if_needed() {
    local dump here=""
    if db_volume_exists; then
        start_db
        here=$(restored_export)
    fi
    dump=$(export_to_use "$here") || die "No map database on the drive (data/map/exports/): prepare it again."
    if [[ -n "$here" && "$(json_get "${dump%.oimdb}.json" sha256)" == "$here" ]]; then
        ok "The map database is up to date: $(build_info region_name)."
        return
    fi
    info "$(json_get "${dump%.oimdb}.json" region_name)'s map database goes into Docker on this computer:"
    info "once, and again after the drive is updated. France takes 10 to 30 minutes."
    [[ -n "$here" ]] || room_in_docker "$dump" || die "Aborted — nothing was changed."
    restore_export "$dump"
}

# export_to_use CHECKSUM — the drive's export to run: the one the computer has, else
# the only one, else the one chosen.
export_to_use() {
    local here="$1" manifests manifest names=() choice=1
    mapfile -t manifests < <(list_exports)
    [[ "${#manifests[@]}" -gt 0 ]] || return 1
    for manifest in "${manifests[@]}"; do
        if [[ -n "$here" && "$(json_get "$manifest" sha256)" == "$here" ]]; then
            echo "${manifest%.json}.oimdb"
            return
        fi
        names+=("$(json_get "$manifest" region_name)")
    done
    if [[ "${#manifests[@]}" -gt 1 ]]; then
        echo "    The drive has several maps:" >&2
        for choice in "${!names[@]}"; do echo "      $((choice + 1))) ${names[$choice]}" >&2; done
        choice=$(choose_number "${#manifests[@]}" 1)
    fi
    manifest="${manifests[$((choice - 1))]}"
    echo "${manifest%.json}.oimdb"
}

# room_in_docker DUMP — whether Docker's disk has room for the database, the images and
# the export's copy while it's restored.
room_in_docker() {
    local folder need
    folder=$(docker info -f '{{.DockerRootDir}}')
    [[ -d "$folder" ]] || return 0
    # Exports made before it was noted: no size known, only the images counted.
    need=$(json_get "${1%.oimdb}.json" db_size)
    room_for $((${need:-0} + IMAGES_SIZE + $(stat -c%s "$1"))) "$folder" "Docker's folder ($folder)"
}

# --- The services -------------------------------------------------------------------

# Another copy of the app (or another program) may have the gate's port already.
check_port_free() {
    [[ -n "$(docker compose ps --quiet --status running gate </dev/null)" ]] && return
    port_is_open "$GATE_PORT" || return 0
    die "Something already uses port $GATE_PORT on this computer (another copy of the app?). Stop it first."
}

port_is_open() {
    (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null
}

# The backend is always made again: one left from before the drive was unplugged
# still looks at the old connection.
start_services() {
    mkdir -p "$GATE_CERT_DIR" "$INSTALLATION_DIR"
    up_services --force-recreate --no-deps backend
    up_services tegola gate
    run_with_timer "Waiting for the map to answer" wait_for_app
    make_slow_tiles
    # An update's new images replaced these. In use, or none: nothing to do.
    docker image prune -f --filter "label=com.docker.compose.project=$OIM_IMAGES" >/dev/null 2>&1 || true
}

# The wiki files, if the drive has them: the cards' links open on their Kiwix server.
start_wiki() {
    compgen -G "$DRIVE_WIKI_DIR/*.zim" >/dev/null || return 0
    if [[ -z "$(docker compose ps --quiet --status running wiki </dev/null)" ]] && port_is_open "$WIKI_PORT"; then
        warn "The wiki isn't started: something already uses port $WIKI_PORT on this computer."
        return
    fi
    docker image inspect "$WIKI_IMAGE" >/dev/null 2>&1 \
        || gunzip -c "$WIKI_IMAGE_TAR" | docker load >/dev/null
    up_services --force-recreate wiki
    ok "The wiki: wiki links open from the drive."
}

# Asked from inside the network, through the gate: no curl needed on the computer.
wait_for_app() {
    local waited=0
    until docker compose exec -T gate curl -fsSk -o /dev/null "https://localhost:$GATE_PORT/" </dev/null; do
        [[ "$waited" -lt "$APP_WAIT_SECONDS" ]] || { docker compose logs --tail 20 gate backend tegola; return 1; }
        sleep 2
        waited=$((waited + 2))
    done
}
