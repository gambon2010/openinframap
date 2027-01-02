# shellcheck shell=bash
# The tile server (Tegola) restarted on new data, and its slow tiles made ahead.
# Sourced by common.sh.

# The maps whose zoomed-out tiles the database takes seconds to make (a zoom 5 tile of
# substations: 5 s), each with its first zoom; their tiles to this zoom are made ahead.
declare -A SLOW_MAPS=([power]=2 [sites]=4)
LAST_ZOOM_MADE_AHEAD=9

# restart_tile_server — Tegola made again, so none of the old data's tiles are left.
restart_tile_server() {
    up_services --force-recreate tegola
    make_slow_tiles
}

# make_slow_tiles — the region's zoomed-out tiles, kept by Tegola for whoever asks
# (France: 20 s; those already made are skipped). Without them the map only waits.
make_slow_tiles() {
    run_with_timer --keep-going "Making the zoomed-out tiles" seed_slow_tiles \
        || warn "Making the zoomed-out tiles failed: the map is slow zoomed out at first."
}

seed_slow_tiles() {
    local map
    for map in "${!SLOW_MAPS[@]}"; do
        region_tiles "${SLOW_MAPS[$map]}" "$LAST_ZOOM_MADE_AHEAD" \
            | docker compose exec -T tegola /opt/tegola --config /etc/tegola/config.toml \
                cache seed tile-list /dev/stdin --map "$map" --concurrency 4 || return
    done
}

# region_tiles FIRST LAST — the region's tiles of these zooms, "z/x/y" a line. (Tegola's
# own --bounds takes degrees for metres, and makes tiles off Africa.)
region_tiles() {
    db_query "SELECT format('%s/%s/%s', z, x, y)
                FROM (SELECT ST_SetSRID(ST_EstimatedExtent('osm_place', 'geometry')::geometry, 3857) AS g) region,
                     generate_series($1, $2) z,
                     generate_series(0, (1 << z) - 1) x,
                     generate_series(0, (1 << z) - 1) y
               WHERE ST_TileEnvelope(z, x, y) && region.g"
}
