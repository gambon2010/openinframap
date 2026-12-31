# shellcheck shell=bash
# data/'s folders (common.sh names them): each one's rule written in it, and an older
# installation's data/downloads/ sorted into them.
# Sourced by common.sh.

# prepare_data_folders — before a script that downloads or builds.
prepare_data_folders() {
    sort_old_downloads
    write_folder_rules
}

# sort_old_downloads — data/downloads/, which held both what's needed and what isn't
# until 2026-12-31, into data/sources/ and data/cache/. On one disk: at once.
sort_old_downloads() {
    local old="$DATA_DIR/downloads" folder
    [[ -d "$old" ]] || return 0
    section "Sorting data/downloads/ into data/sources/ and data/cache/..."
    move_into "$LOGS_DIR" "$old"/osm/build-history.log
    move_into "$OSM_CACHE_DIR" "$old"/osm/filter.txt "$old"/osm/*-filtered.osm.pbf* \
        "$old"/osm/*.objects "$old"/osm/*.indoor.dump* "$old"/osm/*.large-buildings.csv.gz*
    move_into "$CACHE_DIR/basemap" "$old"/basemap/*.stamp
    move_into "$EEZ_DIR" "$old"/EEZ_*
    for folder in osm extra basemap building-heights; do
        move_into "$SOURCES_DIR/$folder" "$old/$folder"/*
        [[ ! -d "$old/$folder" ]] || rmdir --ignore-fail-on-non-empty "$old/$folder"
    done
    # Not empty: something of the same name was in its new place already.
    if rmdir "$old" 2>/dev/null; then
        ok "Done."
    else
        warn "Some files stay in data/downloads/: not known, or there already in data/sources/ or data/cache/."
    fi
}

# move_into FOLDER PATH... — those that exist (a pattern matching nothing is left as it
# is), never over what's there.
move_into() {
    local folder="$1" path
    shift
    for path in "$@"; do
        [[ -e "$path" ]] || continue
        mkdir -p "$folder"
        [[ -e "$folder/$(basename "$path")" ]] || mv "$path" "$folder/"
    done
}

# write_folder_rules — README.txt in each, for whoever opens it in a file manager.
write_folder_rules() {
    folder_rule "$MAP_DIR" "What the app shows: the maps, the pictures, the ready-made databases." \
        "Needed: without it the app has nothing to show."
    folder_rule "$LOCAL_DIR" "This computer's own: accounts, My layers' copies, notes, logs." \
        "Don't delete it: it exists nowhere else."
    folder_rule "$SOURCES_DIR" "What the map is made from, as downloaded." \
        "Don't delete it: the next rebuild needs it, and some of it takes days to download again."
    folder_rule "$CACHE_DIR" "Made on this computer from data/sources/, to rebuild faster." \
        "Can be deleted any time: it's made again, which only takes longer."
}

# folder_rule FOLDER WHAT RULE
folder_rule() {
    mkdir -p "$1"
    printf '%s\n%s\n' "$2" "$3" > "$1/README.txt"
}
