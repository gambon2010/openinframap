"""Fork: where the backend finds its data: the repository's data/ folder (the same
folders as scripts/data_folders.py and scripts/lib/common.sh: a test checks they
agree). In the container only data/map/, read-only but for its satellite-dates/ and
radio/, and data/local/installation/ are mounted, at the same place (/data/map...); the rest is for the
commands run on this computer (grid_check)."""

from pathlib import Path

DATA_DIR = Path(__file__).resolve().parents[3] / "data"

# What the app needs: the offline maps, the Wikidata cache (scripts/fetch_images.py).
MAP_DIR = DATA_DIR / "map"
OFFLINE_MAPS_DIR = MAP_DIR / "offline-maps"
IMAGES_DIR = MAP_DIR / "images"
WIKIDATA_JSON_DIR = MAP_DIR / "wikidata_json"
# The satellite images of chosen places by date, which the backend downloads itself.
SATELLITE_DATES_DIR = MAP_DIR / "satellite-dates"
# The heights of trees and buildings around the radios placed, made by the backend.
RADIO_DIR = MAP_DIR / "radio"
# Which things have a page in the wiki files kept here (scripts/wiki_pages.py).
WIKI_DIR = MAP_DIR / "wiki"

# This installation's own, and what can be downloaded again.
LOCAL_DIR = DATA_DIR / "local"
INSTALLATION_DIR = LOCAL_DIR / "installation"
DOWNLOADS_DIR = DATA_DIR / "downloads"
OSM_DIR = DOWNLOADS_DIR / "osm"

# Agence ORE's lines and gas pipes (scripts/extradata/agence_ore_tiles.py makes it).
AGENCE_ORE_TILES = OFFLINE_MAPS_DIR / "fr-agence-ore.pmtiles"
