# shellcheck shell=bash
# Fork: the helpers build-region.sh's questions use (build/questions.sh): its menus
# (the region, the extra data), what's already on disk, the room Docker needs.
# Sourced by build-region.sh before the questions; not run on its own.

# ---------------------------------------------------------------------------
# Helpers for the steps
# ---------------------------------------------------------------------------

# Run osmium (Docker) with the source extract at /src.osm.pbf and data/cache/osm at /osm.
osmium() {
    mkdir -p "$OSM_CACHE_DIR"  # or Docker makes it, as root
    compose_run --user "$(id -u):$(id -g)" \
        -v "$PBF_SOURCE:/src.osm.pbf:ro,z" -v "$OSM_CACHE_DIR:/osm:z" osmium "$@"
}

# docker_need BYTES FILTERED — room Docker needs for the database built from an
# extract of BYTES (FILTERED: yes if it's the filtered one). The filtered extract
# is ~1-2% of the raw one, and the database ends up ~17× the filtered extract
# (Russia: 53 MB filtered → 1 GB database); the extra 2 GB covers Postgres itself
# and the EEZ boundaries.
docker_need() {
    local bytes="$1"
    [[ "$2" == yes ]] || bytes=$(( bytes / 50 ))
    echo $(( bytes * 20 + 2 * 1024 * 1024 * 1024 ))
}

# The ready-made export of region $1 (its manifest), if there is one.
export_manifest() {
    local manifest="$EXPORTS_DIR/$1.json"
    [[ -f "$manifest" && -f "$EXPORTS_DIR/$1.oimdb" ]] && echo "$manifest"
}

# Ids of regions with a ready-made export in data/map/exports/.
exported_regions() {
    local f
    for f in $(list_exports); do
        basename "$f" .json
    done
}

# export_note MANIFEST — "OSM data as of 2026-10-01, with extra data".
export_note() {
    local note
    note="OSM data as of $(json_get "$1" osm_timestamp | cut -c1-10)"
    [[ -n "$(json_get "$1" extra_data)" ]] && note+=", with extra data"
    echo "$note"
}

# Show what earlier runs left on disk, so nobody re-downloads by accident.
show_local_files() {
    local id f found=0 cached
    section "Already on this machine"
    for f in $(list_exports); do
        found=1
        ok "$(printf '%-22s %7s  ready-made export, %s' "$(basename "$f" .json)" \
            "$(human_size "$(json_get "$f" size)")" "$(export_note "$f")")"
    done
    for id in $(downloaded_regions); do
        found=1
        f=$(extract_file "$id")
        ok "$(printf '%-22s %7s  extract from %s%s' "$id" "$(human_size "$(stat -c%s "$f")")" "$(file_date "$f")" \
            "$([[ -f "$OSM_CACHE_DIR/$id-filtered.osm.pbf" ]] && echo ', filtered')")"
    done
    [[ "$found" == 1 ]] || info "No region downloads yet (they're kept in data/sources/osm/)."
    for f in "$OFFLINE_MAPS_DIR"/*.pmtiles; do
        [[ -f "$f" ]] || continue
        ok "$(printf '%-22s %7s  offline background map, %s detail' "$(basename "$f" .pmtiles)" \
            "$(human_size "$(stat -c%s "$f")")" "$(json_get "${f%.pmtiles}.json" detail 2>/dev/null || echo unknown)")"
    done
    if [[ -f "$EEZ_ZIP" ]]; then
        ok "EEZ country boundaries"
    else
        info "EEZ country boundaries: not downloaded yet"
    fi
    # No cache folder on a fresh checkout: find fails, which mustn't stop the script.
    cached=$({ find "$WIKIDATA_JSON_DIR" -name '*.json' 2>/dev/null || true; } | wc -l)
    if [[ "$cached" -gt 0 ]]; then
        ok "Wikidata cache: $cached entries, $(find "$IMAGES_DIR" -type f 2>/dev/null | wc -l) images"
    fi
    if [[ -s "$BUILD_LOG" ]]; then
        info ""
        info "Recent builds (data/local/logs/build-history.log):"
        tail -n 5 "$BUILD_LOG" | sed "s/^/      ${DIM}/; s/$/${RESET}/"
    fi
}

# --- The region menu (choose_region) ------------------------------------------------

# region_menu_line N ID ONLINE — one line of the region menu: its name, its size
# and what's already here (a ready-made export, a download).
region_menu_line() {
    local n="$1" id="$2" online="$3" name="" url="" size=0 note="" manifest extract
    [[ "$online" == 1 ]] && { IFS=$'\t' read -r name url < <(geofabrik_query lookup "$id") || true; }
    extract=$(extract_file "$id")
    if manifest=$(export_manifest "$id"); then
        [[ -n "$name" ]] || name=$(json_get "$manifest" region_name)
        size=$(json_get "$manifest" size)
        note="${GREEN}✓ ready-made export ($(export_note "$manifest")) — imports in minutes${RESET}${DIM}"
    else
        if [[ -n "$url" ]]; then
            size=$(remote_size "$url")
        elif [[ -f "$extract" ]]; then
            size=$(stat -c%s "$extract")
        fi
        [[ "$id" == "$TEST_REGION" ]] && note="tiny — good for a quick test"
        [[ "$id" == "$PLANET_ID" ]] && note="${YELLOW}slow — takes hours, see the warning${RESET}${DIM}"
        [[ -f "$extract" ]] && note="${GREEN}✓ downloaded $(file_date "$extract")${RESET}${DIM} ${note}"
    fi
    printf "    %3d) %-24s %7s  %s\n" "$n" "${name:-$id}" "$(human_size "$size")" "${DIM}$note${RESET}"
}

# pick_region — the region menu: the continents, the world and the test region
# (online), what's already here, a search, or a file. Sets REGION_ID or PBF_SOURCE.
pick_region() {
    local online=1 choices=() id i=0 search_choice=0 file_choice answer
    fetch_geofabrik_index || online=0
    [[ "$online" == 1 ]] && choices=("${CONTINENTS[@]}" "$PLANET_ID" "$TEST_REGION")
    # Also regions exported or downloaded earlier that aren't in the standard list.
    for id in $(exported_regions) $(downloaded_regions); do
        [[ " ${choices[*]} " == *" $id "* ]] || choices+=("$id")
    done
    echo ""
    [[ "$online" == 1 ]] || warn "No internet connection — showing only what's already on this computer."
    echo "    Which region do you want to build?"
    echo ""
    for id in "${choices[@]}"; do
        i=$((i + 1))
        region_menu_line "$i" "$id" "$online"
    done
    if [[ "$online" == 1 ]]; then
        i=$((i + 1))
        search_choice=$i
        printf "    %3d) %s\n" "$i" "Search for a country, state or province..."
    fi
    file_choice=$((i + 1))
    printf "    %3d) %s\n" "$file_choice" "Use an .osm.pbf file I already have"
    echo ""
    while true; do
        answer=$(choose_number "$file_choice")
        if [[ "$answer" -le ${#choices[@]} ]]; then
            REGION_ID="${choices[$((answer - 1))]}"
            return
        elif [[ "$answer" == "$search_choice" ]]; then
            search_region && return
        else
            read -r -e -p "    Path to the .osm.pbf file: " PBF_SOURCE || die "Aborted."
            PBF_SOURCE="${PBF_SOURCE/#\~/$HOME}"
            [[ -f "$PBF_SOURCE" ]] && return
            warn "File not found: $PBF_SOURCE"
            PBF_SOURCE=""
        fi
    done
}

# search_region — search Geofabrik's regions by name; sets REGION_ID (1: none chosen).
search_region() {
    local term id name parent answer ids=()
    read -r -p "    Search for: " term || die "Aborted."
    [[ -n "$term" ]] || return 1
    while IFS=$'\t' read -r id name parent; do
        ids+=("$id")
        printf "    %3d) %s %s\n" "${#ids[@]}" "$name" "${DIM}${parent:+(in $parent)}${RESET}"
    done < <(geofabrik_query search "$term")
    if [[ ${#ids[@]} -eq 0 ]]; then
        warn "No region matches \"$term\"."
        return 1
    fi
    answer=$(choose_number --or-enter "${#ids[@]}") || return 1
    REGION_ID="${ids[$((answer - 1))]}"
}

# --- Extra data (ask_extra_data) ---------------------------------------------------

# find_kept_extra_data — EXTRA_KEPT: the extra data that will be put back, from
# the database being replaced (saved before it's wiped) or an earlier rebuild.
find_kept_extra_data() {
    local saved="$EXTRA_DIR/$REGION_ID.extra.json"
    EXTRA_KEPT=""
    if [[ "$EXTRA_KEEP" == no ]]; then
        return 0  # --no-extra: none at all (a saved copy stays in data/sources/extra/)
    fi
    if [[ "$EXISTING_REGION_ID" == "$REGION_ID" && "$EXISTING_EXTRA" -gt 0 ]]; then
        EXTRA_KEPT="$(printf "%'d" "$EXISTING_EXTRA") features in the current database"
    elif [[ -f "$EXTRA_DIR/$REGION_ID.extra.dump" ]]; then
        EXTRA_KEPT="$(json_get "$saved" description 2>/dev/null), saved $(json_get "$saved" saved_at 2>/dev/null | cut -c1-10)"
    fi
}

# find_extra_offer — which extra datasets cover the region (extra_data.py offer:
# key <tab> label <tab> cost per line). EXTRA_COVERAGE: covered, none, or unknown
# (a local file, or offline); the datasets in EXTRA_KEYS / _LABELS / _COSTS.
find_extra_offer() {
    local offer="" status=2 key label cost
    EXTRA_COVERAGE=unknown
    EXTRA_KEYS=() EXTRA_LABELS=() EXTRA_COSTS=()
    offer=$(scripts_python "$REPO_ROOT/scripts/extra_data.py" offer --region-id "$REGION_ID" </dev/null 2>/dev/null) \
        && status=0 || status=$?
    case "$status" in
        0) EXTRA_COVERAGE=covered ;;
        1) EXTRA_COVERAGE=none ;;
    esac
    if [[ "$EXTRA_COVERAGE" == covered ]]; then
        while IFS=$'\t' read -r key label cost; do
            EXTRA_KEYS+=("$key") EXTRA_LABELS+=("$label") EXTRA_COSTS+=("$cost")
        done <<<"$offer"
    fi
}

# choose_extra_datasets — the datasets offered, picked by number ("1,3", "all",
# Enter = none); sets EXTRA_CHOOSE.
choose_extra_datasets() {
    local i answer n valid
    for i in "${!EXTRA_KEYS[@]}"; do
        printf '      %d) %s\n         %s\n' "$((i + 1))" "${EXTRA_LABELS[$i]}" "${EXTRA_COSTS[$i]}"
    done
    info "You can also do it later with: uv run --project scripts scripts/extra_data.py import --choose KEY,..."
    EXTRA_CHOOSE=""
    while true; do
        read -r -p "    Choose (e.g. 1,3 or all; Enter = none): " answer || answer=""
        answer="${answer//[[:space:]]/}"
        [[ -z "$answer" ]] && return 0
        if [[ "$answer" == all ]]; then
            EXTRA_CHOOSE=$(IFS=,; echo "${EXTRA_KEYS[*]}")
            return 0
        fi
        EXTRA_CHOOSE="" valid=1
        for n in ${answer//,/ }; do
            if [[ "$n" =~ ^[0-9]+$ && "$n" -ge 1 && "$n" -le "${#EXTRA_KEYS[@]}" ]]; then
                EXTRA_CHOOSE="${EXTRA_CHOOSE:+$EXTRA_CHOOSE,}${EXTRA_KEYS[$((n - 1))]}"
            else
                valid=0
            fi
        done
        [[ "$valid" == 1 ]] && return 0
        warn "Type numbers from the list, separated by commas, or all."
    done
}

# --- The background map --------------------------------------------------------------

# region_outline — the region's outline for the offline maps menu
# (data/map/offline-maps/.area-<region>.geojson, where it looks first): Geofabrik's, else
# the local file's bounding box as a rectangle.
region_outline() {
    local outline="$OFFLINE_MAPS_DIR/.area-$REGION_ID.geojson" bbox
    [[ "$REGION_ID" == "$PLANET_ID" ]] && return 0
    mkdir -p "$OFFLINE_MAPS_DIR"
    if [[ -n "$PBF_URL" ]] && geofabrik_outline "$REGION_ID" "$outline"; then
        return 0
    elif [[ -f "$PBF_SOURCE" ]]; then
        bbox=$(osmium fileinfo -g header.boxes /src.osm.pbf 2>/dev/null | tr -d '() ' | head -1 || true)
        if [[ "$bbox" =~ ^-?[0-9.]+,-?[0-9.]+,-?[0-9.]+,-?[0-9.]+$ ]]; then
            python3 -c 'import json, sys
w, s, e, n = map(float, sys.argv[1].split(","))
json.dump({"type": "Polygon", "coordinates": [[[w, s], [e, s], [e, n], [w, n], [w, s]]]}, open(sys.argv[2], "w"))' "$bbox" "$outline"
        fi
    fi
    return 0
}
