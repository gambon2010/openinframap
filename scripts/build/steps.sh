# shellcheck shell=bash
# Fork: build-region.sh's long steps (after the questions, the build runs them in order). Sourced by build-region.sh (its variables, at the
# top of it, are what the steps share); not run on its own.

# No more questions: the build starts (and is logged).
start_building() {
    echo ""
    info "${BOLD}That's all the questions.${RESET} The rest runs on its own — for a continent this"
    info "can take a few hours, mostly downloading. Safe to interrupt and re-run."
    START=$SECONDS
    BUILD_STARTED=1
    log_build "$REGION_ID  started ($REGION_NAME)"
}

# Download the extract (if needed), verify it, and only then replace the old one.
download_extract() {
    if [[ "$DOWNLOAD" == yes ]]; then
        section "Downloading $REGION_NAME from Geofabrik ($(human_size "$DOWNLOAD_SIZE"))..."
        local status=0
        download "$PBF_URL" "$PBF_SOURCE.new" || status=$?
        [[ "$status" == 0 ]] || die_download "$status" "$REGION_NAME"
        if [[ -n "$REMOTE_MD5" ]]; then
            info "Verifying checksum..."
            if [[ "$(md5sum "$PBF_SOURCE.new" | cut -d' ' -f1)" != "$REMOTE_MD5" ]]; then
                rm -f "$PBF_SOURCE.new"
                die "The download is corrupt (Geofabrik may have published a new extract mid-download). Re-run the script."
            fi
        fi
        rm -f "$PBF_SOURCE.md5"
        mv "$PBF_SOURCE.new" "$PBF_SOURCE"
        [[ -n "$REMOTE_MD5" ]] && echo "$REMOTE_MD5" > "$PBF_SOURCE.md5"
        ok "Downloaded $(human_size "$(stat -c%s "$PBF_SOURCE")")."
    fi
    OSM_TIMESTAMP=$(osmium fileinfo -g header.option.osmosis_replication_timestamp /src.osm.pbf 2>/dev/null || true)
}

# Keep only what the map uses (osmium); an earlier result is reused when neither
# the extract nor the imposm mapping changed. Sets IMPORT_PBF.
filter_extract() {
    IMPORT_PBF="$PBF_SOURCE"
    [[ "$FILTER" == yes ]] || return 0
    section "Filtering the extract down to infrastructure..."
    local filtered="$OSM_CACHE_DIR/$REGION_ID-filtered.osm.pbf" stamp
    mkdir -p "$OSM_CACHE_DIR"
    scripts_python "$REPO_ROOT/scripts/osm_filter.py" > "$OSM_CACHE_DIR/filter.txt"
    stamp=$(stamp_of "$PBF_SOURCE" -- "$OSM_CACHE_DIR/filter.txt")
    if [[ -f "$filtered" ]] && is_current "$filtered.stamp" "$stamp"; then
        ok "Already filtered."
    else
        osmium tags-filter --progress /src.osm.pbf -e /osm/filter.txt \
            -o "/osm/$(basename "$filtered")" --overwrite
        write_stamp "$filtered.stamp" "$stamp"
        ok "$(human_size "$(stat -c%s "$PBF_SOURCE")") → $(human_size "$(stat -c%s "$filtered")")"
    fi
    IMPORT_PBF="$filtered"
}

# Now that the real input size is known: room in Docker for the database.
check_docker_space() {
    local need free
    [[ -n "$DOCKER_ROOT" ]] || return 0
    free=$(free_bytes "$DOCKER_ROOT" 2>/dev/null) || return 0
    need=$(docker_need "$(stat -c%s "$IMPORT_PBF")" "$FILTER")
    if [[ "$need" -gt "$free" ]]; then
        die "The database needs about $(human_size "$need") in $DOCKER_ROOT but only $(human_size "$free") is free.
           Free up some space and re-run — the download and filtering won't be repeated."
    fi
}

# A fresh database (My layers and extra data kept), the imposm import and the SQL
# steps (in SCHEMA_FILES' order).
import_osm() {
    section "Creating a fresh database..."
    fresh_database "$EXISTING_REGION_ID"

    section "Importing with imposm (the longest step)..."
    compose_run --build \
        -v "$IMPORT_PBF:/data.osm.pbf:ro,z" \
        imposm import \
        -connection "postgis://$DB_USER:osm@db/$DB_NAME" \
        -mapping /mapping.json \
        -read /data.osm.pbf \
        -write \
        -optimize \
        -deployproduction \
        -overwritecache

    section "Reading the fork's OpenStreetMap objects..."
    # Sites, places, buildings' names, interiors and points of interest
    # (scripts/osm_objects.py): the views after it read them.
    run_schema views distances stats osm-objects
    run_with_timer "Reading the fork's OpenStreetMap objects" load_osm_objects "$PBF_SOURCE"
    run_with_timer "Reading the large buildings" load_large_buildings "$PBF_SOURCE"
    run_with_timer --keep-going "Reading the peaks' missing altitudes from the terrain" read_peak_heights \
        || warn "Reading the peaks' missing altitudes failed: those peaks show without one."

    section "Creating views..."
    run_schema places "${SITE_SCHEMA_FILES[@]}" grid tower-numbers indoor
    run_with_timer "Creating search indexes" create_search_indexes
    # Extra data kept for this region goes back first; then the extra data tables
    # (which always exist, as Tegola serves them) get whatever is new.
    if [[ -n "$EXTRA_KEPT" && -f "$EXTRA_DIR/$REGION_ID.extra.dump" ]]; then
        if run_with_timer --keep-going "Putting back the extra data" restore_extra_data "$REGION_ID"; then
            EXTRA_RESTORED=1
        else
            warn "Putting back the extra data failed; re-import it with: uv run --project scripts scripts/extra_data.py import"
            db_psql -c "DROP SCHEMA IF EXISTS extra CASCADE;"
        fi
    fi
    run_with_timer --keep-going "Reading buildings' interiors" import_indoor "$PBF_SOURCE" \
        || warn "Reading buildings' interiors failed; the map works without them. Retry with: bash scripts/import-indoor.sh"
    # Then everything with a name, for the search box (extra_data.py and
    # osm_objects.py refresh it when they change).
    run_schema extra "${DEPOT_SCHEMA_FILES[@]}" "${OFFICIAL_SCHEMA_FILES[@]}" site-records search poi-families poi search-places search-markers military-units landmarks
    put_back_my_layers
}

# Country boundaries and the per-country stats.
import_boundaries() {
    [[ "$HAVE_EEZ" == 1 ]] || return 0
    section "Importing country boundaries..."
    run_with_timer "Importing EEZ boundaries" import_eez
    # Per-country stats pages read from the stats schema; production refreshes it
    # on a schedule, here one snapshot of the freshly imported data is enough.
    run_schema local-stats
}

# What was built (oim_build_info: read by the scripts, the exports and the backend).
record_build() {
    db_psql <<SQL
CREATE TABLE oim_build_info (key text PRIMARY KEY, value text NOT NULL);
INSERT INTO oim_build_info VALUES
    ('region_id',     '$REGION_ID'),
    ('region_name',   '${REGION_NAME//\'/\'\'}'),
    ('source',        '${PBF_URL:-local file}'),
    ('osm_timestamp', '${OSM_TIMESTAMP:-unknown}'),
    ('eez',           '$HAVE_EEZ'),
    ('git_commit',    '$(git rev-parse --short HEAD 2>/dev/null || echo unknown)'),
    ('schema_hash',   '$(schema_hash)'),
    ('schema_hash_without_sites', '$(schema_hash_without_sites)'),
    ('import_hash',   '$(import_hash)'),
    ('mapping_hash',  '$(mapping_hash)'),
    ('built_at',      '$(date -u +%Y-%m-%dT%H:%M:%SZ)');
SQL
}

# Extra data: after the build info, which says which region to cover. Kept data
# is checked against the new OSM data (which may now have some of it).
import_extra_data() {
    local db_url args=()
    db_url=$(database_url)
    if [[ "$EXTRA_RESTORED" == 1 && "$EXTRA_NEW" != yes ]]; then
        section "Checking the kept extra data against the new OSM data..."
        scripts_python "$REPO_ROOT/scripts/extra_data.py" --db-url "$db_url" dedupe \
            || warn "Checking failed; the extra data is there but may overlap OSM. Retry with: uv run --project scripts scripts/extra_data.py dedupe"
    fi
    if [[ "$EXTRA_NEW" == yes ]]; then
        section "Importing extra data (outside OpenStreetMap)..."
        [[ -n "$EXTRA_CHOOSE" ]] && args+=(--choose "$EXTRA_CHOOSE")
        # A fresh copy (asked for when there's kept data): not reusing earlier downloads.
        [[ -n "$EXTRA_KEPT" ]] && args+=(--refresh)
        scripts_python "$REPO_ROOT/scripts/extra_data.py" --db-url "$db_url" import "${args[@]}" \
            || warn "Importing extra data failed; the map works without it. Retry with: uv run --project scripts scripts/extra_data.py import"
    fi
}

# Tegola (recreated: no tiles cached from the old data), and the backend.
start_tile_server() {
    section "Starting the Tegola tile server..."
    restart_map_services
}

# The offline background map (made here) and the maps chosen in the menu (downloaded
# in the background, the build not waiting), after everything else: a failure here
# doesn't lose the build.
offline_background() {
    make_background_maps
    start_maps_queue
    select_satellite
    section "Background map"
    select_basemap
}

# The background maps prepare_background_map chose: the world's (downloaded), the
# region's (made from its extract).
make_background_maps() {
    local maps=(scripts_python "$REPO_ROOT/scripts/offline-maps.py" maps --yes --source protomaps
        --maps-dir "$OFFLINE_MAPS_DIR" --index "$GEOFABRIK_INDEX")
    if [[ "$BASEMAP_WORLD" == 1 ]]; then
        section "The world's background map, zoomed out..."
        "${maps[@]}" --area world --zoom 8 || warn "The world's background map wasn't downloaded (no network?)."
    fi
    if [[ -n "$BASEMAP_AREA" ]]; then
        section "The background map..."
        "${maps[@]}" --area "$BASEMAP_AREA" --region "$BASEMAP_AREA" \
            || warn "The background map wasn't made; the build goes on without it. Again: bash scripts/offline-maps.sh"
    fi
}

# The Wikidata cache for the info popups (if asked).
cache_wikidata() {
    [[ "$IMAGES" == yes ]] || return 0
    section "Caching Wikidata data and images (already-cached ones are skipped)..."
    scripts_python "$REPO_ROOT/scripts/fetch_images.py" \
        || warn "Caching Wikidata images stopped; run it again to go on: uv run --project scripts scripts/fetch_images.py"
}

# What was built, and an out-of-date export made again.
finish() {
    local took
    took=$(duration $((SECONDS - START)))
    BUILD_DONE=1
    log_build "$REGION_ID  completed in $took (OSM data as of ${OSM_TIMESTAMP:-unknown})"
    done_banner "$REGION_NAME is built"
    info "OSM data as of: ${OSM_TIMESTAMP:-unknown}"
    info "Database size:  $(db_query "SELECT pg_size_pretty(pg_database_size('$DB_NAME'))")"
    info "Took:           $took"
    [[ "$HAVE_EEZ" == 1 ]] || warn "No EEZ boundaries — search and area/stats pages won't work. Re-run to add them."
    echo ""
    # A ready-made export of the region made before this build is out of date now.
    if [[ "$REEXPORT" == yes ]]; then
        reexport_if_outdated
    fi
    echo ""
    info "Start the app with: bash scripts/start.sh"
}
