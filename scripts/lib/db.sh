# shellcheck shell=bash
# The database (Docker Compose service "db"): starting it, running SQL, what was
# built, the schema files and their fingerprint.
# Sourced by common.sh.

# Name indexes for search (as on openinframap.org), using upstream's
# web-backend/create_indexes.py. Without them search gets slow on large regions.
# Indexes that already exist are skipped.
create_search_indexes() {
    backend_python create_indexes.py
}

# Run a SQL file against the osm database (for use with run_with_timer).
run_sql_file() {
    db_psql < "$1"
}

db_psql() {
    docker compose exec -T -e PGOPTIONS="-c client_min_messages=warning" db psql -v ON_ERROR_STOP=1 -q -U "$DB_USER" "$DB_NAME" "$@"
}

db_query() {
    docker compose exec -T db psql -U "$DB_USER" "$DB_NAME" -tAc "$1" </dev/null 2>/dev/null
}

# Start the db service and wait until the osm user can run queries. On a fresh
# volume the init scripts (schema/dev-init.sql) run before that's possible.
start_db() {
    up_services db
    local elapsed=0
    until db_query "SELECT 1" >/dev/null; do
        [[ "$elapsed" -ge 180 ]] && die "Postgres did not become ready within 180s. Check: docker compose logs db"
        sleep 2
        elapsed=$((elapsed + 2))
    done
}

# Prints the value stored by build-region.sh for $1, or nothing if the
# database is missing or was never fully built.
build_info() {
    db_query "SELECT value FROM oim_build_info WHERE key = '$1'" || true
}

compose_project() {
    docker compose config </dev/null | sed -n 's/^name: //p'
}

# True if this Compose project's database volume exists (built or not).
db_volume_exists() {
    docker volume inspect "$(compose_project)_postgres_data" >/dev/null 2>&1
}

# Docker images needed to run (db, tegola, backend, the gate in both kinds) and build
# (imposm, osmium, loom) offline.
project_images() {
    local project
    # On a drive, named after the project they were saved from (docker-compose.drive.yml).
    project="${OIM_IMAGES:-$(compose_project)}"
    docker compose config --images db </dev/null
    echo "$project-tegola" "$project-backend" "$project-gate" "$project-imposm" "$project-osmium" "$project-loom" | tr ' ' '\n'
}

# Those that make the critical sites (military ones among them), in the order they run.
SITE_SCHEMA_FILES=(site-rules site-overrides-named site-overrides-unnamed site-overrides-closed site-overrides-not-military site-overrides-likely site-overrides site-kinds site-plants sites site-parts site-points)

# Those that make the depots, in the order they run.
DEPOT_SCHEMA_FILES=(depot-uses depot-findings depots smaller-depots)

# Those that tie the official lists' entries to places and put the missing ones on the map,
# in the order they run: after the sites and the extra data's tables.
OFFICIAL_SCHEMA_FILES=(official-checked official-ties official-sites)

# The SQL files that make a built database, by name (schema_file finds them:
# upstream's in schema/, the fork's in schema/fork/), in the order they run:
# functions.sql when the database is created, eez.sql with the country boundaries,
# the rest in build-region.sh. A test (scripts/tests) checks every schema file is
# either here or in SCHEMA_NOT_BUILT, and that build-region.sh runs these in order.
SCHEMA_FILES=(functions views distances stats osm-objects places "${SITE_SCHEMA_FILES[@]}" grid tower-numbers indoor extra "${DEPOT_SCHEMA_FILES[@]}" "${OFFICIAL_SCHEMA_FILES[@]}" site-records search poi-families poi search-places search-markers military-units landmarks eez local-stats)

# Not part of a build: database creation (dev-init, prod-init) and production jobs.
SCHEMA_NOT_BUILT=(dev-init prod-init refresh_matviews)

# What each step says while it runs (run_schema).
declare -A SCHEMA_LABELS=(
    [views]="Creating map views"
    [distances]="Preparing real-metre distances"
    [stats]="Creating stats tables"
    [places]="Preparing place search"
    [site-rules]="Reading the military name rules"
    [site-overrides-named]="Reading the named sites set by hand"
    [site-overrides-unnamed]="Reading the unnamed military areas"
    [site-overrides-closed]="Reading the closed military areas"
    [site-overrides-not-military]="Reading the places that aren't military"
    [site-overrides-likely]="Reading the sites only likely to be what they seem"
    [site-overrides]="Putting the sites set by hand together"
    [site-kinds]="Reading what critical sites are"
    [site-plants]="Finding the tanks and silos inside plants"
    [sites]="Sorting critical sites"
    [official-checked]="Reading the official places checked by hand"
    [official-ties]="Matching the official lists with the map"
    [official-sites]="Adding the official lists' places"
    [site-records]="Tying the registers to places"
    [site-parts]="Finding the military bases' parts"
    [site-points]="Grouping critical sites"
    [grid]="Building the power grid network"
    [tower-numbers]="Preparing tower numbers"
    [osm-objects]="Preparing the fork's OpenStreetMap objects"
    [indoor]="Preparing building interiors"
    [extra]="Creating extra data tables"
    [depot-uses]="Reading what depots are used for"
    [depot-findings]="Reading what was found about each depot"
    [depots]="Placing the depots"
    [smaller-depots]="Finding the smaller depots"
    [search]="Preparing search"
    [poi-families]="Reading the families of shops and services"
    [poi]="Preparing the search for points of interest"
    [search-places]="Preparing the search for streets, waters, bridges and peaks"
    [search-markers]="Preparing the search for distance markers, level crossings and exits"
    [military-units]="Placing the Army's units at their garrisons"
    [landmarks]="Finding the landmarks: peaks, tall towers"
    [local-stats]="Computing per-country stats"
)

# schema_file NAME — the path of schema file NAME: the fork's (schema/fork/) or
# upstream's (schema/).
schema_file() {
    if [[ -f "$REPO_ROOT/schema/fork/$1.sql" ]]; then
        echo "$REPO_ROOT/schema/fork/$1.sql"
    else
        echo "$REPO_ROOT/schema/$1.sql"
    fi
}

# run_schema NAME... — run schema file NAME, each a timed step.
run_schema() {
    local name
    for name in "$@"; do
        run_with_timer "${SCHEMA_LABELS[$name]:-Running $name.sql}" run_sql_file "$(schema_file "$name")"
    done
}

# missing_tables — the tables and views the fork's schema files make that the database
# hasn't got, on one line. Making a table again deletes the ones that read it (CASCADE):
# a step left out after it leaves a hole nothing else would show.
missing_tables() {
    local files=() name made
    for name in "${SCHEMA_FILES[@]}"; do
        # The country boundaries' are only there when they were asked for.
        [[ "$name" == eez || ! -f "$REPO_ROOT/schema/fork/$name.sql" ]] || files+=("$(schema_file "$name")")
    done
    made=$(sed -nE 's/^CREATE (OR REPLACE )?(TABLE|VIEW|MATERIALIZED VIEW) (IF NOT EXISTS )?([a-z_.]+).*/\4/p' "${files[@]}" \
        | sort -u | paste -sd,)
    db_query "SELECT string_agg(name, ', ') FROM unnest('{$made}'::text[]) AS name WHERE to_regclass(name) IS NULL"
}

# The code the fork's imported data is made by (relative to the repository): the
# objects' and the interiors' loaders.
LOADER_CODE=(scripts/osm_objects.py scripts/osm_objects_load.py scripts/osm_groups.py scripts/osm_object_kinds.py scripts/osm_named_ways.py scripts/osm_markers.py scripts/osm_large_buildings.py scripts/indoor.py
    web-backend/src/fork/indoor/link.py web-backend/src/fork/indoor/__main__.py)

# mapping_hash — of what imposm imports alone: with the same, `rebuild-sql.sh --objects`
# can bring a database up to the loaders' changes.
mapping_hash() {
    cat "$REPO_ROOT"/imposm/*.py | md5sum | cut -c1-12
}

# import_hash — a fingerprint of what the imported data is made by: imposm's mapping
# and LOADER_CODE. Stored in builds: rebuild-sql.sh refuses a database whose differs.
import_hash() {
    cat "$REPO_ROOT"/imposm/*.py "${LOADER_CODE[@]/#/$REPO_ROOT/}" | md5sum | cut -c1-12
}

# A fingerprint of what shapes the database: the imposm mapping and SCHEMA_FILES.
# Stored in builds and exports; import-db.sh warns when an export's differs.
schema_hash() {
    local files=("$REPO_ROOT"/imposm/*.py) name
    for name in "${SCHEMA_FILES[@]}"; do files+=("$(schema_file "$name")"); done
    cat "${files[@]}" | md5sum | cut -c1-12
}

# The same without the critical sites' files: `rebuild-sql.sh --sites` refuses a
# database whose differs, as it would leave the other files' changes out.
schema_hash_without_sites() {
    local files=() name
    for name in "${SCHEMA_FILES[@]}"; do
        [[ " ${SITE_SCHEMA_FILES[*]} ${OFFICIAL_SCHEMA_FILES[*]} " == *" $name "* ]] || files+=("$(schema_file "$name")")
    done
    cat "${files[@]}" | md5sum | cut -c1-12
}

# Number the towers along their lines (web-backend/src/fork/tower_numbers/). After
# grid.sql and tower-numbers.sql (the empty tables).
number_towers() {
    backend_python -m src.fork.tower_numbers >/dev/null
}

# database_url — this Compose project's own database, from this computer. Docker is asked
# for its port: a fixed one would reach another project's database (the map's own, from
# the test build's).
database_url() {
    local address
    address=$(docker compose port db 5432 2>/dev/null | head -1)
    # Port 0: Docker's answer for a port that isn't published.
    [[ -n "$address" && "$address" != *:0 ]] || die "The database's port isn't published on this computer (docker-compose.override.yml)."
    echo "postgresql://$DB_USER:osm@$address/$DB_NAME"
}

# load_osm_objects [EXTRACT] — the fork's OpenStreetMap objects (sites, places, named
# buildings, interiors' pieces, points of interest) from the region's extract
# (scripts/osm_objects.py), into osm_object. Before the SQL that reads them.
load_osm_objects() {
    local extract="${1:-}" args=() db_url
    db_url=$(database_url) || return
    [[ -n "$extract" ]] && args+=(--extract "$extract")
    scripts_python "$REPO_ROOT/scripts/osm_objects.py" \
        --db-url "$db_url" "${args[@]}"
}

# load_large_buildings [EXTRACT] — the buildings large enough to be a depot, from the
# region's extract (scripts/osm_large_buildings.py), into osm_large_building.
load_large_buildings() {
    local extract="${1:-}" args=() db_url
    db_url=$(database_url) || return
    [[ -n "$extract" ]] && args+=(--extract "$extract")
    scripts_python "$REPO_ROOT/scripts/osm_large_buildings.py" \
        --db-url "$db_url" "${args[@]}"
}

# read_peak_heights — the altitude of the peaks mapped without one, from the terrain
# (web-backend/src/fork/terrain/peak_heights.py). After load_osm_objects, before
# landmarks.sql.
read_peak_heights() {
    backend_python -m src.fork.terrain.peak_heights
}

# import_indoor [EXTRACT] — buildings' interiors (scripts/indoor.py fills osm_indoor
# from osm_object's pieces), then each piece's building on the background map (the
# backend's src/fork/indoor). After indoor.sql and load_osm_objects. With the build's
# EXTRACT: kept in the cache for the next build, and put back instead when made from the
# same extract, background map and code (France: 18 minutes saved).
import_indoor() {
    local extract="${1:-}" saved stamp db_url
    if [[ -n "$extract" ]]; then
        saved="$OSM_CACHE_DIR/$(basename "$extract" .osm.pbf).indoor.dump"
        stamp=$(indoor_stamp "$extract")
        if [[ -f "$saved" ]] && is_current "$saved.stamp" "$stamp"; then
            info "Interiors linked from this extract and background map already: put back."
            put_back_indoor "$saved"
            return
        fi
    fi
    # Each step after the last has worked (run with --keep-going, errexit is off here).
    db_url=$(database_url) || return
    scripts_python "$REPO_ROOT/scripts/indoor.py" \
        --db-url "$db_url" || return
    backend_python -m src.fork.indoor || return
    # Both steps rewrite every row (its building, its floors): the old copies freed.
    db_psql -c "VACUUM (FULL, ANALYZE) osm_indoor, indoor_building;" || return
    if [[ -n "$extract" ]]; then
        save_indoor "$saved" && write_stamp "$saved.stamp" "$stamp"
    fi
}

# indoor_stamp EXTRACT — what the interiors are made from: the extract (osm_object's
# pieces), the region's background map (the buildings they're linked to), the code.
indoor_stamp() {
    local code=("${LOADER_CODE[@]}" schema/fork/indoor.sql)
    stamp_of "$1" "$OFFLINE_MAPS_DIR/$REGION_ID.pmtiles" -- "${code[@]/#/$REPO_ROOT/}"
}

# save_indoor FILE / put_back_indoor FILE — the interiors' two tables kept for the next
# build (in data/cache/: made again when lost).
save_indoor() {
    mkdir -p "$(dirname "$1")"
    rm -f "$1.stamp"
    docker compose exec -T db pg_dump -U "$DB_USER" -Fc --data-only -t osm_indoor -t indoor_building \
        "$DB_NAME" > "$1.part" && mv "$1.part" "$1"
}

put_back_indoor() {
    db_psql -c "TRUNCATE osm_indoor, indoor_building;" || return
    docker compose exec -T db pg_restore -U "$DB_USER" -d "$DB_NAME" --data-only --no-owner \
        --exit-on-error < "$1" || return
    db_psql -c "ANALYZE osm_indoor; ANALYZE indoor_building;"
}

# --- Replacing the database (build-region.sh, import-db.sh) ------------------------

# fresh_database [EXTRA_REGION] — an empty database, keeping what isn't the map's:
# My layers and the accounts (always), and the extra data of EXTRA_REGION (if it has any; slow to
# download again). Sets SERVICES_WERE_RUNNING: the backend and the gate, if running
# (restart_map_services brings them back: the wipe stops every service).
fresh_database() {
    local extra_region="${1:-}" count mine my_layers_kept=0
    SERVICES_WERE_RUNNING=$(docker compose ps --services --status running 2>/dev/null </dev/null \
        | grep -xE 'backend|gate' || true)
    if db_volume_exists; then
        start_db
        if ! count=$(extra_feature_count) || ! mine=$(user_data_count); then
            die "The database didn't say what it holds, so it was left as it was. Run this again."
        fi
        if [[ -n "$extra_region" && "$count" -gt 0 ]]; then
            run_with_timer --keep-going "Saving the extra data ($(printf "%'d" "$count") features)" \
                save_extra_data "$extra_region" \
                || die "Saving the extra data failed, so the database was left as it was."
            ok "Saved to data/sources/extra/$extra_region.extra.dump"
        fi
        if [[ "$mine" -gt 0 ]]; then
            run_with_timer --keep-going "Saving My layers" save_user_data \
                || die "Saving My layers failed, so the database was left as it was."
            my_layers_kept=1
            ok "Saved to $USERDATA_DUMP"
        fi
    fi
    # My layers' numbers start over, from an export's or an older copy: another
    # installation from now on, or two changes would have the same number.
    [[ "$my_layers_kept" == 1 ]] || forget_installation
    # -v removes this project's volumes only (database, imposm cache).
    docker compose --progress quiet down -v --remove-orphans </dev/null
    start_db
    ok "Fresh database ready."
}

# put_back_my_layers — My layers saved by fresh_database (or an earlier run) go
# back, then the towers are numbered. After tower-numbers.sql.
put_back_my_layers() {
    if [[ -f "$USERDATA_DUMP" ]]; then
        run_with_timer --keep-going "Putting back My layers" restore_user_data \
            || { warn "Putting back My layers failed; they're still in $USERDATA_DUMP"; forget_installation; }
    fi
    run_with_timer --keep-going "Numbering towers along their lines" number_towers \
        || warn "Numbering towers failed; towers have no numbers. Retry: bash scripts/number-towers.sh"
}

# restart_map_services — Tegola recreated (no tiles cached from the old data), and
# the backend if it was running before fresh_database.
restart_map_services() {
    up_services --force-recreate tegola
    ok "Tile server running on http://localhost:$TEGOLA_PORT"
    local service
    for service in ${SERVICES_WERE_RUNNING:-}; do
        up_services "$service"
        ok "$service started again"
    done
}
