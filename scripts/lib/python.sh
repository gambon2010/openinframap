# shellcheck shell=bash
# ---------------------------------------------------------------------------
# Python for the scripts: with their packages (scripts/pyproject.toml: mercantile,
# pmtiles, filelock), in an environment uv makes and keeps up to date
# (scripts/.venv). Source common.sh, not this.
# ---------------------------------------------------------------------------

# scripts_python ARGS... — python -I ARGS... in the scripts' environment (made on
# first use; offline, the one there is used).
scripts_python() {
    uv run --quiet --project "$REPO_ROOT/scripts" python -I "$@"
}

# wiki_pages ARGS... — scripts/wiki_pages.py, with what it needs to read the wiki files.
wiki_pages() {
    uv run --quiet --project "$REPO_ROOT/scripts" --group wiki python -I "$REPO_ROOT/scripts/wiki_pages.py" "$@"
}
