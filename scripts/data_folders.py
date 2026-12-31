"""Fork: where the scripts keep their data (the same folders as lib/common.sh's and
the backend's src/fork/paths.py: scripts/tests/test_one_source.py checks they agree).

data/map/        what the app needs (copied to a drive, only read when running)
data/local/      this installation's own (never overwritten by an update)
data/sources/    what the map is made from: never deleted without asking (the next
                 rebuild needs it; some of it takes days to download again)
data/cache/      made here from the sources: can be deleted any time (only costs time)
data/installers/ Docker and the development tools, for computers without the internet
"""

from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "data"

MAP_DIR = DATA_DIR / "map"
OFFLINE_MAPS_DIR = MAP_DIR / "offline-maps"
IMAGES_DIR = MAP_DIR / "images"
WIKIDATA_JSON_DIR = MAP_DIR / "wikidata_json"
SATELLITE_DATES_DIR = MAP_DIR / "satellite-dates"
RADIO_DIR = MAP_DIR / "radio"
WIKI_DIR = MAP_DIR / "wiki"

LOCAL_DIR = DATA_DIR / "local"
# Lists of sites to check by hand and their aerial photos (site_photos.py).
CHECKS_DIR = LOCAL_DIR / "checks"

SOURCES_DIR = DATA_DIR / "sources"
OSM_DIR = SOURCES_DIR / "osm"
EXTRA_DIR = SOURCES_DIR / "extra"

CACHE_DIR = DATA_DIR / "cache"
# What's made from an OpenStreetMap extract, kept for the next build.
OSM_CACHE_DIR = CACHE_DIR / "osm"

INSTALLERS_DIR = DATA_DIR / "installers"
