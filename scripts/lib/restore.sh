# shellcheck shell=bash
# Restoring a ready-made export (export-db.sh's) into a fresh database: import-db.sh
# and run.sh.
# Sourced by common.sh.

# Tables and indexes restored at once (fewer on a computer with fewer processors), and
# the memory each index may be made in.
RESTORE_JOBS=4
RESTORE_INDEX_MEMORY=512MB

# restore_export DUMP — check it, replace the database by it (My layers kept), and
# note which export it is (restored_export).
restore_export() {
    local dump="$1" checksum
    checksum=$(json_get "${dump%.oimdb}.json" sha256)
    run_with_timer "Checking the export isn't damaged" check_export "$dump" "$checksum"
    section "Restoring..."
    fresh_database
    run_with_timer "Restoring the database" restore_dump "$dump"
    # My layers (kept from this computer) go back; the towers are numbered again.
    run_schema tower-numbers
    put_back_my_layers
    db_psql -c "INSERT INTO oim_build_info VALUES ('restored_export', '$checksum')
                ON CONFLICT (key) DO UPDATE SET value = excluded.value;"
}

# restored_export — the checksum of the export the database was restored from, whole;
# empty for a database built here, or a restore stopped halfway.
restored_export() {
    build_info restored_export
}

check_export() {
    [[ "$(sha256sum "$1" | cut -d' ' -f1)" == "$2" ]] \
        || { echo "The export file is damaged (checksum mismatch) — copy it again." >&2; return 1; }
}

# restore_dump DUMP — into a fresh database, which already has PostGIS, its
# spatial_ref_sys table and the helper functions from schema/functions.sql.
restore_dump() {
    local dump="$1" work
    work=$(mktemp -d)
    # Extensions aren't part of the export (it only has the data schemas), but
    # the search indexes need pg_trgm and the search view unaccent. Both are
    # trusted extensions, so the database owner can enable them.
    db_psql -c "CREATE EXTENSION IF NOT EXISTS pg_trgm; CREATE EXTENSION IF NOT EXISTS unaccent;" || return
    db_query "SELECT DISTINCT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public'" > "$work/existing-functions" || return
    docker compose exec -T db pg_restore -l < "$dump" \
        | without_existing "$work/existing-functions" > "$work/restore-list" || return
    docker compose cp "$work/restore-list" db:/tmp/restore-list || return
    rm -rf "$work"
    # Copied in: several jobs each read their own part of the file, which standard
    # input can't give.
    docker compose cp "$dump" db:/tmp/export.oimdb || return
    docker compose exec -T -e PGOPTIONS="-c maintenance_work_mem=$RESTORE_INDEX_MEMORY" db \
        pg_restore -U "$DB_USER" -d "$DB_NAME" --jobs "$(restore_jobs)" \
        --no-owner --no-privileges --exit-on-error -L /tmp/restore-list /tmp/export.oimdb || return
    docker compose exec -T db rm -f /tmp/export.oimdb /tmp/restore-list
}

restore_jobs() {
    local processors
    processors=$(nproc)
    echo $((processors < RESTORE_JOBS ? processors : RESTORE_JOBS))
}

# without_existing FILE — an export's list (pg_restore -l) without what a fresh database
# has: the functions named in FILE, the public schema, spatial_ref_sys. (Functions from
# views.sql, which Tegola needs, aren't there yet and do get restored.)
without_existing() {
    awk 'NR == FNR { existing[$1] = 1; next }
         ($4 == "FUNCTION" || $4 == "AGGREGATE") && $5 == "public" {
             name = $6; sub(/\(.*/, "", name); if (name in existing) next }
         / SCHEMA - public / || / TABLE DATA public spatial_ref_sys / { next }
         { print }' "$1" -
}
