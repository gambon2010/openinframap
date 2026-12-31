# The data folders: what's needed, what isn't (spec 10.151; plan, 2026-12-31)

Asked (2026-12-31): organise the files so that nothing needed to rebuild the data can be
deleted by mistake.

## What's wrong

`data/downloads/` is documented as "delete it any time to free space". That isn't true of all
of it (measured 2026-12-31, 34 GB):

- **slow or uncertain to get back:** the warehouses' documents (44 MB, but a day at one request
  every ten seconds), IGN's building heights (30 GB of downloads for about 2.3 GB kept), INPI's company
  files (19 GB, an account needed; the annual accounts kept on the owner's word), the copy of
  the extra data taken before a rebuild (2.2 GB), the builds' log;
- **quick to get back:** OpenStreetMap's extract, SIRENE, the addresses, the map's other
  inputs. But a new download is a newer edition, not the same one;
- **made here from the others:** the filtered extract, the objects' lists, the interiors.

## One question decides where a file goes: what if it's deleted?

| Folder | What | Deleted? |
|---|---|---|
| `data/map/` | what the app shows | the app needs it (as now) |
| `data/local/` | this installation's own: accounts, layers, notes | lost for good (as now) |
| **`data/sources/`** | everything the map is made from: `osm/`, `extra/`, `basemap/`, `building-heights/`, `eez/` | **never without asking**: the next rebuild needs it |
| **`data/cache/`** | made here from the sources, or an archive being unpacked | **any time**: only costs time, no download |
| `data/installers/` | as now | as now |

`data/downloads/` disappears: its name says where a file came from, not whether it's needed.

- Each folder gets a `README.txt` saying its rule, for whoever opens it in a file manager.
- The builds' log goes to `data/local/logs/`.
- A rebuild says first which sources are missing and what it would fetch, with the size.
- The clean-up reports only ever name `data/cache/`.

## How

1. The paths are defined in three places that a test keeps in step (`scripts/data_folders.py`,
   `lib/common.sh`, the backend's `paths.py`): `SOURCES_DIR` and `CACHE_DIR` replace
   `DOWNLOADS_DIR`; what's made here (`osm_filter`, `osm_objects`, `osm_large_buildings`, the
   interiors) goes to the cache.
2. The files here are moved, not downloaded again (same disk: at once). An installation made before
   has its folder moved the same way by the first script run.
3. The stamps (what a file was made from) hold names, sizes and dates, not folders: moving
   doesn't cause a rebuild. Checked by building twice.
4. Docs, `.gitignore`, the drive's preparation.

**Done (2026-12-31)**, while Géorisques was closed and nothing wrote in the folders. The sea boundaries
converted to SQL stay with the sources: converting them needs the internet. The builds' log is in
`data/local/logs/`.

Already done (2026-12-31): a map records whose building heights it has; made again, those
deleted since are fetched, instead of going back to 5 m without a word.
