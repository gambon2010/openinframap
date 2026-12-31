# shellcheck shell=bash
# Fork: build-region.sh's questions (everything asked before the first long step),
# one function each; their helpers in build/question-helpers.sh. Sourced by
# build-region.sh (its variables, at the top of it, are what the steps share); not
# run on its own.

# ---------------------------------------------------------------------------
# The steps (each a function; the build runs them in order at the end)
# ---------------------------------------------------------------------------

# Docker, curl, python3, unzip, uv, and the osmium image.
check_prerequisites() {
    banner "build the map database"
    section "Checking prerequisites..."
    local missing=0
    check_cmd docker  "https://docs.docker.com/get-docker/"       || missing=1
    check_cmd curl    "dnf install curl  /  apt install curl"     || missing=1
    check_cmd python3 "dnf install python3  /  apt install python3" || missing=1
    check_cmd unzip   "dnf install unzip  /  apt install unzip"   || missing=1
    check_cmd uv      "https://docs.astral.sh/uv/ (curl -LsSf https://astral.sh/uv/install.sh | sh)" || missing=1
    if [[ "$missing" != 0 ]]; then
        point_to_installers
        die "Install the missing tools above, then re-run this script."
    fi
    docker info >/dev/null 2>&1 || die "Docker is installed but not running (or your user can't access it)."
    docker compose version >/dev/null 2>&1 || die "Docker Compose v2 is required ('docker compose', not 'docker-compose')."
    docker compose --progress quiet --profile tools build osmium </dev/null
}

# The region to build (menu, or --region / --pbf).
choose_region() {
    show_local_files
    section "Choosing a region..."
    if [[ -z "$REGION_ID" && -z "$PBF_SOURCE" ]]; then
        [[ "$ASSUME_YES" == 1 ]] && die "--yes needs --region or --pbf."
        pick_region
    fi
}

# A ready-made export of the region: import it instead (and stop here).
offer_ready_made() {
    local manifest args
    if [[ -n "$REGION_ID" && -z "$PBF_SOURCE" && "$REBUILD" == no ]] \
        && manifest=$(export_manifest "$REGION_ID"); then
        info "There's a ready-made export of this region ($(export_note "$manifest"))."
        [[ -n "$(json_get "$manifest" extra_data)" ]] && info "Its extra data: $(json_get "$manifest" extra_data)"
        if ask_yes_no "Import it? (No = download and rebuild from scratch)" y; then
            args=("$EXPORTS_DIR/$REGION_ID.oimdb")
            [[ "$ASSUME_YES" == 1 ]] && args+=(--yes)
            exec bash "$REPO_ROOT/scripts/import-db.sh" "${args[@]}"
        fi
    fi
}

# The region's name, where it comes from and its size (a local file, Geofabrik,
# or an earlier download when offline).
find_region_source() {
    if [[ -n "$PBF_SOURCE" ]]; then
        [[ -f "$PBF_SOURCE" ]] || die "File not found: $PBF_SOURCE"
        PBF_SOURCE="$(cd "$(dirname "$PBF_SOURCE")" && pwd)/$(basename "$PBF_SOURCE")"
        REGION_ID="$(basename "$PBF_SOURCE" .osm.pbf | tr -c 'A-Za-z0-9_.\n-' '-')"
        REGION_NAME="$REGION_ID (local file)"
    else
        if fetch_geofabrik_index; then
            IFS=$'\t' read -r REGION_NAME PBF_URL < <(geofabrik_query lookup "$REGION_ID") || true
        fi
        PBF_SOURCE=$(extract_file "$REGION_ID")
        if [[ -n "$PBF_URL" ]]; then
            DOWNLOAD_SIZE=$(remote_size "$PBF_URL")
        elif [[ -f "$PBF_SOURCE" ]]; then
            # Offline (or not a Geofabrik region): rebuild from the earlier download.
            REGION_NAME="${REGION_NAME:-$REGION_ID}"
        else
            die "Unknown region '$REGION_ID', or no internet connection to download it."
        fi
    fi
    ok "$REGION_NAME"
    if [[ "$REGION_ID" == "$PLANET_ID" ]]; then
        section "Building the whole world takes a while"
        warn "Download: ~$(human_size "$DOWNLOAD_SIZE") from openstreetmap.org — about 30 min on a fast"
        warn "          connection, 2–3 hours at 10 MB/s. It resumes if interrupted."
        warn "Filtering: roughly 30–60 min (osmium reads the whole file once)."
        warn "Import, views and stats: probably under an hour."
        warn "Disk: ~100 GB in data/sources/osm/ plus 30–50 GB for the database (checked below)."
        info "Everything runs unattended after the questions, and finished steps aren't"
        info "repeated if you re-run, so it's fine to leave it overnight."
        ask_yes_no "Build the whole world?" y || die "Aborted — nothing was changed."
    fi
}

# Whether to download (missing, or a newer extract), decided now so nothing is
# asked later.
decide_download() {
    [[ -n "$PBF_URL" ]] || return 0
    REMOTE_MD5=$(download --quick "$PBF_URL.md5" | cut -d' ' -f1 || true)
    if [[ ! -f "$PBF_SOURCE" ]]; then
        DOWNLOAD=yes
        [[ -f "$PBF_SOURCE.new.part" ]] && info "Resuming an earlier, unfinished download."
    elif [[ -z "$REMOTE_MD5" ]]; then
        info "Using the extract downloaded on $(file_date "$PBF_SOURCE") (can't reach Geofabrik to check for a newer one)."
    elif [[ "$(cat "$PBF_SOURCE.md5" 2>/dev/null)" == "$REMOTE_MD5" ]]; then
        ok "Already downloaded, and it's the latest extract — no download needed."
    else
        info "You already have this region, downloaded on $(file_date "$PBF_SOURCE")."
        info "Geofabrik has a newer extract ($(human_size "$DOWNLOAD_SIZE"))."
        if [[ "$REFRESH" == yes ]]; then
            DOWNLOAD=yes
        elif [[ "$ASSUME_YES" != 1 ]] && ask_yes_no "Download the newer one? (No = use the one you have)" n; then
            DOWNLOAD=yes
        else
            ok "Using the extract you already have."
        fi
    fi
}

# Room for the download (the raw extract plus the much smaller filtered copy) and,
# roughly, for the database.
check_space() {
    local need raw
    mkdir -p "$OSM_DIR"
    need=$(( DOWNLOAD_SIZE * 115 / 100 ))
    [[ "$DOWNLOAD" == no && -f "$PBF_SOURCE" ]] && need=$(( $(stat -c%s "$PBF_SOURCE") * 15 / 100 ))
    room_for "$need" "$OSM_DIR" "data/sources/osm/" || die "Not enough disk space in $OSM_DIR."
    DOCKER_ROOT=$(docker info -f '{{.DockerRootDir}}' 2>/dev/null || true)
    if [[ -n "$DOCKER_ROOT" ]] && free_bytes "$DOCKER_ROOT" >/dev/null 2>&1; then
        raw=$DOWNLOAD_SIZE
        [[ -f "$PBF_SOURCE" ]] && raw=$(stat -c%s "$PBF_SOURCE")
        room_for "$(docker_need "$raw" no)" "$DOCKER_ROOT" "Docker ($DOCKER_ROOT)" \
            || die "Not enough disk space for Docker."
    fi
}

# The database there is replaced: say so, and note its extra data.
confirm_replacing_database() {
    db_volume_exists || return 0
    section "Existing database"
    start_db
    local existing
    existing=$(build_info region_name)
    if [[ -n "$existing" ]]; then
        info "Your local database currently contains: ${BOLD}$existing${RESET}"
    else
        info "There is an existing local database (possibly an unfinished build)."
    fi
    info "Building a new region ${BOLD}deletes it${RESET} and starts from scratch."
    ask_yes_no "Delete the existing database and continue?" y || die "Aborted — nothing was changed."
    # Its extra data (not from OSM) is saved first and kept for its region.
    EXISTING_REGION_ID=$(build_info region_id)
    EXISTING_EXTRA=$(extra_feature_count) \
        || die "The database didn't say what it holds — nothing was changed. Run this again."
}

# Country boundaries (EEZ), and caching Wikidata images at the end.
ask_boundaries_and_images() {
    section "Country boundaries"
    if ensure_eez_zip; then
        HAVE_EEZ=1
        ok "EEZ boundaries found."
    fi
    [[ "$IMAGES" == ask && "$ASSUME_YES" == 1 ]] && IMAGES=no
    if [[ "$IMAGES" == ask ]]; then
        section "Wikidata images"
        info "Info popups can show photos and details from Wikidata. Caching them for"
        info "offline use makes ~2 requests per second, so it can take hours for a"
        info "continent. You can always do it later with: uv run --project scripts scripts/fetch_images.py"
        IMAGES=no
        if ask_yes_no "Cache Wikidata images at the end of the build?" n; then
            IMAGES=yes
        fi
    fi
}

# Extra data (not from OSM): what's kept from before, and what to add.
ask_extra_data() {
    find_kept_extra_data
    EXTRA_COVERAGE=unknown
    if [[ "$EXTRA_NEW" != no ]]; then
        find_extra_offer
    fi
    case "$EXTRA_NEW" in
        yes)
            if [[ "$EXTRA_COVERAGE" == none ]]; then
                info "No extra data covers $REGION_NAME, so --extra does nothing."
                EXTRA_NEW=no
            elif [[ "$EXTRA_COVERAGE" == covered && -z "$EXTRA_CHOOSE" ]]; then
                EXTRA_CHOOSE=$(IFS=,; echo "${EXTRA_KEYS[*]}")  # --extra: all of it
            fi
            ;;
        ask)
            EXTRA_NEW=no
            if [[ -n "$EXTRA_KEPT" ]]; then
                section "Extra data (not from OpenStreetMap)"
                ok "The extra data for this region is kept: $EXTRA_KEPT"
                info "It's put back without downloading it again, minus anything the new OSM data has."
            fi
            if [[ "$ASSUME_YES" == 1 || "$EXTRA_COVERAGE" == none ]]; then
                :  # nothing more (kept data still goes back)
            elif [[ "$EXTRA_COVERAGE" == unknown ]]; then
                [[ -n "$EXTRA_KEPT" ]] || section "Extra data (not from OpenStreetMap)"
                info "Couldn't check which extra data covers this region (a local file, or no internet)."
                if ask_yes_no "Import any that covers it at the end of the build?" n; then
                    EXTRA_NEW=yes
                fi
            else
                if [[ -n "$EXTRA_KEPT" ]]; then
                    info "Choose any to download again (a fresh copy replaces the kept one):"
                else
                    section "Extra data (not from OpenStreetMap)"
                    info "Open data published outside OpenStreetMap covers this region. It's drawn like"
                    info "the OSM data, and its popups say where it comes from. Choose what to import"
                    info "at the end of the build:"
                fi
                choose_extra_datasets
                if [[ -n "$EXTRA_CHOOSE" ]]; then
                    EXTRA_NEW=yes
                fi
            fi
            ;;
    esac
    if [[ -n "$EXTRA_CHOOSE" ]]; then
        info "Extra data to import: $EXTRA_CHOOSE"
    fi
}

# The background maps the build makes itself after the import (make_background_maps:
# not through the offline maps queue, which may hold days of satellite imagery). Other
# maps: the offline maps menu (ask_satellite).
prepare_background_map() {
    region_outline
    # The whole world zoomed out (to zoom 8: every country's borders and names,
    # 560 MB) comes by default, once; --basemap none leaves it out.
    if [[ "$BASEMAP_MODE" != none && ! -f "$OFFLINE_MAPS_DIR/world.pmtiles" ]]; then
        BASEMAP_WORLD=1
    fi
    # The region's own: asked for, or there already (from an earlier build: made again
    # from this build's OpenStreetMap, so the map and the data have one date; kept as
    # it is when made from the same).
    local area
    area=$(maps_area)
    if [[ "$BASEMAP_MODE" == full || ( "$BASEMAP_MODE" != none && "$area" != world \
          && -f "$OFFLINE_MAPS_DIR/$area.pmtiles" ) ]]; then
        BASEMAP_AREA="$area"
    fi
    return 0
}

# The region as the offline maps menu calls it (the planet: world).
maps_area() {
    if [[ "$REGION_ID" == "$PLANET_ID" ]]; then echo world; else echo "$REGION_ID"; fi
}

# Satellite imagery (lib/offline-maps.sh).
ask_satellite() {
    choose_offline_maps "$(maps_area)"
}

# What the build will download, so that a source deleted by mistake is noticed before.
say_what_is_fetched() {
    local for_map="" found=0
    section "To download"
    if [[ "$DOWNLOAD" == yes ]]; then
        found=1
        info "OpenStreetMap's extract: $(human_size "$DOWNLOAD_SIZE")"
    fi
    if [[ -n "$BASEMAP_AREA" ]]; then
        # Only told: the build goes on, and downloads what it needs either way.
        for_map=$(scripts_python "$REPO_ROOT/scripts/offline-maps.py" missing-sources --area "$BASEMAP_AREA" </dev/null) \
            || { found=1; warn "Couldn't tell what the background map needs."; }
    fi
    if [[ -n "$for_map" ]]; then
        found=1
        say_map_sources "$for_map"
    fi
    if [[ "$EXTRA_NEW" == yes ]]; then
        found=1
        info "The extra data chosen (files already in data/sources/extra/ are reused)"
    fi
    if [[ "$found" == 0 ]]; then
        ok "Nothing: everything the build needs is here."
    fi
}

# say_map_sources LINES — each source of the background map to download (its address, if
# it has one, a tab, its name), with its size.
say_map_sources() {
    local url what size
    while IFS='|' read -r url what; do
        size=""
        if [[ -n "$url" ]]; then
            size=": $(human_size "$(remote_size "$url")")"
        fi
        info "For the background map, $what$size"
    done < <(tr '\t' '|' <<<"$1")
}
