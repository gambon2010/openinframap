# shellcheck shell=bash
# The Docker images saved for computers without the internet
# (data/map/exports/docker-images.tar.gz) and what's in them (docker-images.json):
# saved by export-db.sh and prepare-drive.sh, loaded by import-db.sh and run.sh.
# Sourced by common.sh.

IMAGES_MANIFEST="${DOCKER_IMAGES_TAR%.tar.gz}.json"
# Which saved images this computer loaded last (their saved_at).
IMAGES_LOADED="$LOCAL_DIR/docker-images-loaded"

# save_images — every image the project runs on, current: all but db are built from
# this repository (the gate builds the frontend into its image: a minute or two when
# it changed). Nothing is written when those saved are the same.
save_images() {
    docker compose --progress quiet --profile tools \
        build tegola backend gate imposm osmium loom </dev/null
    remove_superseded_images
    if [[ -f "$DOCKER_IMAGES_TAR" && -f "$IMAGES_MANIFEST" \
        && "$(json_get "$IMAGES_MANIFEST" ids)" == "$(image_ids)" ]]; then
        ok "The Docker images saved are up to date."
        return
    fi
    run_with_timer "Saving the Docker images" write_images
    json_write "$IMAGES_MANIFEST" \
        project="$(compose_project)" \
        architecture="$(docker image inspect -f '{{.Architecture}}' "$(compose_project)-gate")" \
        saved_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
        ids="$(image_ids)"
    ok "$(human_size "$(stat -c%s "$DOCKER_IMAGES_TAR")") → data/map/exports/$(basename "$DOCKER_IMAGES_TAR")"
}

write_images() {
    local images
    mapfile -t images < <(project_images)
    docker save "${images[@]}" | gzip -1 > "$DOCKER_IMAGES_TAR.part"
    mv "$DOCKER_IMAGES_TAR.part" "$DOCKER_IMAGES_TAR"
}

# The images' ids, on one line.
image_ids() {
    local images
    mapfile -t images < <(project_images)
    docker image inspect -f '{{.Id}}' "${images[@]}" | paste -sd ' ' -
}

# load_images — from the saved file, unless this computer has these already. (Their ids
# aren't compared: they differ between Docker's two ways of storing images.)
load_images() {
    local saved_at
    saved_at=$(json_get "$IMAGES_MANIFEST" saved_at)
    if [[ "$(cat "$IMAGES_LOADED" 2>/dev/null)" == "$saved_at" ]] && has_images; then
        return
    fi
    run_with_timer "Loading the Docker images" unpack_images
    mkdir -p "$LOCAL_DIR"
    echo "$saved_at" > "$IMAGES_LOADED"
}

unpack_images() {
    gunzip -c "$DOCKER_IMAGES_TAR" | docker load
}

# Every image the project runs on is in Docker.
has_images() {
    local images
    mapfile -t images < <(project_images)
    docker image inspect "${images[@]}" >/dev/null 2>&1
}
