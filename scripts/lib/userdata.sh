# shellcheck shell=bash
# "My layers" and the accounts (the userdata schema, made by the backend: web-
# backend/src/fork/userdata/) belong to this computer, not to a region: saved
# before the database is wiped and put back afterwards, by build-region.sh and
# import-db.sh.
# Sourced by common.sh.

USERDATA_DUMP="$LOCAL_DIR/userdata/userdata.dump"

# The copy before that one, in case it was never put back (a build interrupted after the
# wipe, then the app used on the empty database).
USERDATA_DUMP_BEFORE="$LOCAL_DIR/userdata/userdata.before.dump"

# user_data_count — the accounts and the times "My layers" were saved; 0: nothing to
# keep. Fails when the database doesn't answer: unknown isn't nothing.
user_data_count() {
    local made
    made=$(db_query "SELECT to_regclass('userdata.app_user') IS NOT NULL") || return
    if [[ "$made" == t ]]; then
        db_query "SELECT (SELECT count(*) FROM userdata.app_user) + (SELECT count(*) FROM userdata.save)"
    else
        echo 0
    fi
}

save_user_data() {
    mkdir -p "$(dirname "$USERDATA_DUMP")"
    docker compose exec -T db pg_dump -U "$DB_USER" -Fc -n userdata "$DB_NAME" > "$USERDATA_DUMP.part" || return 1
    [[ ! -f "$USERDATA_DUMP" ]] || mv "$USERDATA_DUMP" "$USERDATA_DUMP_BEFORE"
    mv "$USERDATA_DUMP.part" "$USERDATA_DUMP"
}

# restore_user_data — put the saved layers back (replacing any from an import).
restore_user_data() {
    db_psql -c "DROP SCHEMA IF EXISTS userdata CASCADE; CREATE SCHEMA userdata;" || return 1
    docker compose exec -T db pg_restore -U "$DB_USER" -d "$DB_NAME" --no-owner --no-privileges \
        --exit-on-error -n userdata < "$USERDATA_DUMP"
}

# forget_installation — the backend makes a new identity at the next change
# (web-backend/src/fork/userdata/installation.py).
forget_installation() {
    rm -f "$INSTALLATION_DIR/identity.json"
}
