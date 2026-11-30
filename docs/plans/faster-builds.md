# Faster builds (plan, 2026-11-30)

Asked (spec 10.126): a France build takes too long; reuse what hasn't changed, and a
quicker way to rebuild after a code change.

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
  (data/downloads/osm/, a cache) after the step, put back when the download, the
  background map's edition and the interiors' code are the same.
- **The fork's objects** (13): their rows (the CSV files the load reads) kept in
  data/downloads/osm/, reused when the download and the loader's code are the same;
  only the load runs (a few minutes).
- **The background map** (22 + 15, when asked): not made again when its edition is
  the download's date and the numbering's inputs (areas, code) are the same.

With the same download: about 2 hours → about 30 minutes (2¾ hours → 30 with the
background map).

## 2. Rebuild the SQL only

`build-region.sh --sql-only`: the database kept (no download, no wipe, no imposm, no
loaders); the SQL steps run again, then the search, Tegola, the export. For a change
in the SQL or the rules (sites, places, search): about 15 minutes. Refused when the
database wasn't built from this region, or its import isn't the current mapping's
(the schema fingerprint tells).

## Found

- A build asked for a background map runs the whole offline maps queue (the
  satellite download too: days). Its own job only should run.
