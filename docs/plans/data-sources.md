# Fewer data sources (plan, 2026-11-29)

Asked (spec 10.125): combine the data sources that can share information, and keep
each thing once. Not started. Builds on the points of interest plan
(poi-search.md), which it simplifies.

## Today (measured 2026-11-24)

Database 8.4 GB, files about 92 GB.

1. **Our OpenStreetMap download** (France, 2026-10-15, 5.1 GB), read four times a
   build: the main import (upstream's infrastructure tables; the fork's `osm_site`
   245,583 rows and `osm_place` 306,946), buildings' names (`osm_building_name`,
   two osmium passes), interiors (`osm_indoor`, one pass), railways and taxiways for
   the offline maps. Built from them: sites (`site_feature` 207,247), the grid,
   tower numbers, stats, the search (`search_feature` 617,016).
2. **A second OpenStreetMap: the background map** (Protomaps' daily build, another
   date, `france.pmtiles` 5.1 GB): drawn, and read for buildings (outlines, ids,
   numbers, copies) and points of interest ("What's inside").
3. **Extra data:** Agence ORE (lines 14.8 million rows, 4.3 GB; pipelines 1.1 GB;
   substations 130 MB), Géorisques ICPE (25 MB), communes and neighbourhoods
   (501 MB).
4. EEZ boundaries (83 MB). 5. Terrain and photos (files). 6. Wikidata (files).
7. My layers, accounts, and the tower numbers' register (`userdata.tower_ref`,
   1.6 million rows, 183 MB).

Problems: two OpenStreetMap dates (an object in one, not the other); the same
download read four times; one object in several tables (a town hall in `osm_site`,
`site_feature`, `osm_building_name`, `search_feature`), told apart by name and
distance; Agence ORE's lines most of the database; a stored register for towers.

## Proposed, in five steps

### 1. One OpenStreetMap date: our own background map

Build `<region>.pmtiles` from our download with **Planetiler** and **Protomaps'
own profile** (github.com/protomaps/basemaps, `tiles/`, BSD; the same tool and code
Protomaps' daily build uses): the same layers, fields and feature ids, so the map's
style, the buildings' module, the numbers and copies keep working unchanged. Then
buildings, names, interiors, sites, numbers and points of interest all come from one
OpenStreetMap date. `world.pmtiles` (zoomed out, the rest of the world) stays
downloaded.

- At build, after the import, in Docker (Java). France: to measure (Planetiler's
  own figures: well under an hour for a country this size on 8 cores, 31 GB of
  memory is enough); the result about the size of today's file.
- The background map's edition is then the build's: a building's number holds from
  one build to the next while its area's buildings don't change.
- Removed: downloading Protomaps' regional extract (`pmtiles extract`).
- Checked: the same buildings and ids as Protomaps' file on Luxembourg, then on an
  area of France (tests compare the two).

### 2. One read of the download

One osmium pass keeping everything any import needs (upstream's infrastructure
filter, as `osm_filter.py` makes it, plus what the fork's own data needs: named
objects, the sites' keys, places, indoor, level, repeat_on) into one smaller file,
`<region>-used.osm.pbf` (about 1.5 GB for France), read by the main import and by
step 3's loader. Planetiler reads the whole download (a background map needs
everything): two reads a build instead of five.

- The railways and taxiways for the zoomed-out background map come from Planetiler's
  own output then (its `roads` layer has the railways' kinds), or from the used file.

### 3. One table for the fork's OpenStreetMap objects

`osm_object`: every object the fork uses, once, by its OpenStreetMap id ("w4487769"):
its name, the tags the fork reads (a short list, as jsonb), a point inside it, its
outline where something draws or tests it (sites, rooms, buildings with a name),
its floors, its building. Filled by one loader (`scripts/osm_objects.py`) from the
used file. Replaces the fork's own tables, each becoming a view of it:

| Today | Becomes |
|---|---|
| `osm_site` (Imposm, `imposm/sites.py`) | view `site_object`: the sites' keys, same columns |
| `osm_place` (Imposm, `imposm/places.py`) | view `place_object`: places |
| `osm_building_name` (`building_names.py`) | view: named buildings |
| `osm_indoor` raw (`indoor.py`) | view: indoor pieces (the link step stays) |
| planned `osm_poi` | view: named points of interest |

- The sites' SQL reads `site_object` instead of `osm_site`: same columns, so few
  changes. **Checked before switching:** the same 207,247 sites, kind by kind and id
  by id (a script compares both; the hand-checked military lists in
  data/local/checks/ unchanged).
- `search_feature` reads `osm_object` once per object, with its site kind when it
  is one: no name-and-distance guessing.
- Upstream's infrastructure tables stay as they are (merges).
- Removed: `imposm/sites.py`, `imposm/places.py`, `building_names.py`, the cut in
  `indoor.py`, `background/pois.py` ("What's inside" reads `osm_object`).

### 4. Less space

- **Agence ORE's lines and pipelines as a tile file**, not database rows (the
  substations, searched, stay in the database). Today they're drawn, copied into My
  layers (their whole shape, `map_data.py`) and, at import, checked against
  OpenStreetMap's lines (`remove_osm_duplicates`). Then: imported into temporary
  tables as now, the duplicates removed there, written to a tile file
  (tippecanoe or Planetiler), the tables dropped; served like the background map;
  a copy takes its whole shape from the file's most detailed tiles, its pieces
  joined (as a building's outline is, `background/buildings.py`). The database
  loses about 5.4 GB; the file: to measure (likely about 1 GB).
- **Tower numbers like building numbers:** worked out at build from the lines, no
  register: `userdata.tower_ref` goes (183 MB). A tower's number can change when
  its line changes in OpenStreetMap (as building numbers with a new background
  map). Or, if numbers must hold across builds: a register one row per line, its
  towers in order (about 15 MB).

### 5. Points of interest searched

poi-search.md's search, card and "What's inside" on `osm_object`.

## Time

1. Our background map: 2 days (Planetiler in Docker, the build step, the checks).
2. One read: half a day.
3. One table, the sites switched after the identical check: 2½ days.
4. Agence ORE as tiles: 1½ days; tower numbers: half a day.
5. Points of interest: 2 days.

About 9 days, each step shippable on its own, in this order (step 1 first: every
later step then reads one OpenStreetMap date).

## To decide

- Tower numbers: worked out each build, or a small register so they hold?
- Agence ORE as a tile file: its lines then can't be queried in SQL (nothing does
  but the import's duplicate check, kept before the file is made, and copies, read
  from the file); fine?
