#!/usr/bin/env bash
set -euo pipefail

# ---------------------------------------------------------------------------
# prepare-drive.sh — put the whole app on an external drive, or update it there
#
#   bash scripts/prepare-drive.sh /path/to/drive
#
# Copies into <drive>/openinframap/: the code (as committed), data/map/ (the maps, the
# database's export, the Docker images, made again first if out of date) and
# data/installers/ (Docker, WSL); and, if you say so, the wiki files the links open in
# (Wikipedia's is over 100 GB). On another computer, Linux: bash run.sh; Windows:
# run-on-windows.bat (START-HERE.txt on the drive says so). No internet needed there.
#
# Run it again to update the drive: only what changed is sent. Format the drive as
# exFAT for Linux and Windows; FAT32 can't hold files over 4 GB.
#
#   --yes, -y   don't ask questions
# ---------------------------------------------------------------------------

# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"
cd "$REPO_ROOT"

APP_FOLDER=openinframap
START_HERE="$REPO_ROOT/scripts/drive/START-HERE.txt"
# Linux file systems Windows can't read, and the one that can't hold large files.
LINUX_ONLY=" ext2 ext3 ext4 btrfs xfs f2fs "
TOO_SMALL=" vfat msdos "
# FAT-like file systems store times to 2 seconds. Symbolic links (some fonts) are sent
# as the files they point to, and Linux owners and rights left out: exFAT has neither.
COPY=(rsync --recursive --times --copy-links --modify-window=2 "--chmod=D755,F644"
    --delete --partial-dir=.rsync-partial)

main() {
    local drive=""
    while [[ $# -gt 0 ]]; do
        case "$1" in
            --yes|-y)  ASSUME_YES=1 ;;
            -h|--help) sed -n '5,19p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
            -*)        die "Unknown option: $1 (see --help)" ;;
            *)         drive="$1" ;;
        esac
        shift
    done
    banner "prepare an external drive"
    [[ -n "$drive" ]] || die "Which drive? bash scripts/prepare-drive.sh /path/to/drive"
    check_drive "$drive"
    require_docker

    section "What goes on the drive..."
    check_installers
    check_code
    update_export
    choose_wiki "$drive/$APP_FOLDER"

    CODE=$(mktemp -d)
    trap 'rm -rf "$CODE"' EXIT
    git archive HEAD | tar -x -C "$CODE"
    local app="$drive/$APP_FOLDER"
    check_room "$app"

    section "Copying (unplugging now only means running this again)..."
    copy_app "$app"
    cp "$START_HERE" "$drive/"
    run_with_timer "Writing the last of it to the drive" sync -f "$drive"
    done_banner "The drive is ready"
    info "Eject it, plug it into another computer, and follow START-HERE.txt."
}

# check_drive DRIVE — there, writable, a file system that will do, and nothing of
# somebody else's where the app goes.
check_drive() {
    local drive="$1" filesystem app="$1/$APP_FOLDER"
    [[ -d "$drive" && -w "$drive" ]] || die "Not a folder I can write to: $drive (is the drive plugged in?)"
    filesystem=$(findmnt -no FSTYPE -T "$drive")
    [[ "$TOO_SMALL" != *" $filesystem "* ]] \
        || die "The drive is FAT32, which can't hold files over 4 GB. Format it as exFAT (this erases it), then run this again."
    [[ "$LINUX_ONLY" != *" $filesystem "* ]] \
        || warn "The drive is $filesystem: Windows can't read it (exFAT works on both)."
    if [[ -d "$app" && ! -f "$app/run.sh" && -n "$(ls -A "$app")" ]]; then
        die "$app exists and isn't this app: move it away first (its files would be deleted)."
    fi
    if [[ "$(stat -c %d "$drive")" == "$(stat -c %d "$REPO_ROOT")" ]]; then
        warn "$drive is on the same disk as this project: is the drive really mounted there?"
        ask_yes_no "Copy there anyway?" n || die "Aborted — nothing was changed."
    fi
}

check_installers() {
    local missing="run: uv run --project scripts scripts/fetch_installers.py --only linux --only windows"
    [[ -f "$INSTALLERS_DIR/install-docker.sh" ]] || die "Docker's installers aren't here (data/installers/): $missing"
    compgen -G "$INSTALLERS_DIR/docker/windows/*.wsl" >/dev/null \
        || warn "Windows' Ubuntu isn't in data/installers/: the drive won't start on Windows ($missing)"
}

check_code() {
    [[ -z "$(git status --porcelain)" ]] \
        || warn "Changes that aren't committed don't go on the drive (git status lists them)."
}

# The database's export and the Docker images, made again when out of date.
update_export() {
    if db_volume_exists; then
        start_db
        # Without this fingerprint matching, the drive's code would expect other tables.
        [[ "$(build_info schema_hash)" == "$(schema_hash)" ]] \
            || die "The map database is older than the code: run bash scripts/rebuild-sql.sh first."
        needs_export && bash "$REPO_ROOT/scripts/export-db.sh" --yes --no-docker-images
    fi
    [[ -n "$(list_exports)" ]] || die "There's no map database to put on the drive. Build one: bash scripts/build-region.sh"
    save_images
}

needs_export() {
    local region
    region=$(build_info region_id)
    [[ -n "$region" ]] || return 1
    [[ ! -f "$EXPORTS_DIR/$region.oimdb" ]] || export_outdated
}

# choose_wiki APP — whether the wiki files (scripts/wiki_pages.py) go too: by default as
# they are on the drive now. WIKI_COPY: which files of WIKI_FOLDER, none if not.
WIKI_FOLDER=""
WIKI_COPY=()
choose_wiki() {
    local files=() file size on_drive=n
    [[ -f "$WIKI_DIR/pages.json" ]] || return 0
    mapfile -t files < <(wiki_pages --files)
    [[ "${#files[@]}" -gt 0 ]] || return 0
    [[ -d "$1/data/wiki" ]] && on_drive=y
    size=$(du -cb "${files[@]}" | tail -1 | cut -f1)
    ask_yes_no "The wiki files too, for links to work without the internet ($(human_size "$size"))?" "$on_drive" \
        || return 0
    WIKI_FOLDER="$(dirname "${files[0]}")/"
    for file in "${files[@]}"; do WIKI_COPY+=("--include=/$(basename "$file")"); done
    WIKI_COPY+=("--exclude=*" --delete-excluded)
    save_wiki_image
}

# The Kiwix server showing them on the other computer.
save_wiki_image() {
    [[ ! -f "$WIKI_IMAGE_TAR" ]] || return 0
    docker image inspect "$WIKI_IMAGE" >/dev/null 2>&1 || docker pull --quiet "$WIKI_IMAGE"
    rm -f "$(dirname "$WIKI_IMAGE_TAR")"/kiwix-serve-*.tar.gz
    mkdir -p "$(dirname "$WIKI_IMAGE_TAR")"
    docker save "$WIKI_IMAGE" | gzip > "$WIKI_IMAGE_TAR.part"
    mv "$WIKI_IMAGE_TAR.part" "$WIKI_IMAGE_TAR"
}

# check_room APP — what's left to send against what the drive has free.
check_room() {
    local app="$1" need=0 part
    for part in "$CODE/" "$MAP_DIR/" "$INSTALLERS_DIR/"; do
        need=$((need + $(bytes_to_send "$part" "$app")))
    done
    [[ -z "$WIKI_FOLDER" ]] || need=$((need + $(bytes_to_send "$WIKI_FOLDER" "$app" "${WIKI_COPY[@]}")))
    room_for "$need" "$(dirname "$app")" "the drive" || die "Aborted — nothing was copied."
}

# bytes_to_send FROM APP [RSYNC_OPTION ...] — by rsync's own count, copying nothing.
bytes_to_send() {
    local to
    to=$(destination "$1" "$2")
    LC_ALL=C "${COPY[@]}" "${@:3}" --dry-run --stats "$1" "$to" 2>/dev/null \
        | sed -n 's/^Total transferred file size: \([0-9,]*\) bytes$/\1/p' | tr -d ,
}

# destination FROM APP — where a part goes in the drive's copy.
destination() {
    case "$1" in
        "$MAP_DIR/")        echo "$2/data/map/" ;;
        "$WIKI_FOLDER")     echo "$2/data/wiki/" ;;
        "$INSTALLERS_DIR/") echo "$2/data/installers/" ;;
        *)                  echo "$2/" ;;
    esac
}

copy_app() {
    local app="$1" quiet=(--info=progress2)
    [[ -t 1 ]] || quiet=()
    mkdir -p "$app/data/map" "$app/data/installers"
    # The code by content: its files' times are the commit's.
    "${COPY[@]}" --checksum --exclude=/data/ "$CODE/" "$app/"
    ok "The code"
    "${COPY[@]}" "${quiet[@]}" --exclude='*.part' "$MAP_DIR/" "$app/data/map/"
    ok "The maps, the database, the app"
    "${COPY[@]}" "${quiet[@]}" "$INSTALLERS_DIR/" "$app/data/installers/"
    ok "Docker's and Windows' installers"
    [[ -n "$WIKI_FOLDER" ]] || return 0
    mkdir -p "$app/data/wiki"
    "${COPY[@]}" "${quiet[@]}" "${WIKI_COPY[@]}" "$WIKI_FOLDER" "$app/data/wiki/"
    ok "The wiki files"
}

main "$@"
