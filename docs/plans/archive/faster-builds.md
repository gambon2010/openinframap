# Faster builds (plan, 2026-11-30)

Asked (spec 10.126): a France build takes too long; reuse what hasn't changed, and a
quicker way to rebuild after a code change. Done (2026-11-30).

## Measured (France, 2026-11-30, the same download as the last build)

| Step | Minutes |
|---|---|
| Agence ORE checked against OpenStreetMap again (reload 40, check 22, tile file 14) | 77 |
| Buildings' interiors linked to buildings | 18.5 |
| The fork's objects (`osm_objects.py`: two osmium passes, export, load) | 13 |
| The other SQL (sites 4, grid 2, search 1, points of interest 3, places, indexes) | 11 |
| osmium filter for imposm (made again: its filter had changed) | 5 |
| imposm (infrastructure only) | 0.6 |
| EEZ, stats, towers, Tegola, export | 4 |
| **Total** | **128** |

Not in it (`--basemap none`): the background map, 22 minutes, and its zoomed-out
companion, about 15.

## 1. Skip what hasn't changed

Each as the osmium filter already does: the inputs' identity (the download's size
and date, the code's fingerprint) noted beside the result; the same next time:
reused.

- **Agence ORE's check** (77 minutes): skipped when every source was checked
  against this OpenStreetMap data with these rules (`extra.source.checked_against`,
  `extradata/checked.py`). **Done.**
- **The interiors' link** (18.5): `osm_indoor` and `indoor_building` saved aside
  (data/downloads/osm/<region>-latest.indoor.dump, 22 MB) after the step, put back
  when the download, the background map and the code are the same. **Done:** 17
  minutes → 2 seconds.
- **The fork's objects** (13): their rows kept (data/downloads/osm/<region>-latest.objects/,
  gzipped, 360 MB), reused when the download and the loader's code are the same;
  only the load runs. **Done:** 12 minutes → 3.4.
- **The background map** (22 + 15, when asked): kept when made from the same extract,
  inputs, outline, numbering areas and code (`basemap.py`'s `map_stamp`). **Done**
  (tested; France's file has no stamp yet: the next build with it makes it once).

With the same download: about 2 hours → about 30 minutes (2¾ hours → 30 with the
background map).

## 2. Rebuild the SQL only

`scripts/rebuild-sql.sh` (a script of its own, like number-towers.sh, rather than a
build option: none of the build's questions apply): the database kept; the fork's
SQL steps run again (upstream's views.sql and stats.sql can't, and the fork doesn't
change them), the search's indexes, the tower numbers, Tegola, the export. Refused
when the database's `import_hash` (imposm's mapping, the loaders' code: recorded by
builds) isn't the current one. **Done:** 12½ minutes for France with the export. On a
built database, the remade tables are dropped with what reads them (CASCADE: the
search is made again after).

## Found

- A build asked for a background map ran the whole offline maps queue (the
  satellite download too: days). **Fixed:** the build makes its own background maps
  (`make_background_maps`), the queue runs only for maps chosen in its menu.
- Agence ORE's check, when the OpenStreetMap data is new, still reloads 19 million
  lines (40 minutes) before checking them. Left as it is: once per new download.
