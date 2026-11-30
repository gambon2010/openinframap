# Fewer data sources (plan, 2026-11-29)

Asked (spec 10.125): combine the data sources that can share information, keep each
thing once, take less space. Done on branch data-sources (2026-11-30): every step,
running on France. Database 8.4 GB → 4.1 GB (with the points of interest's search,
0.5 GB); the France export 2.6 GB → 0.8 GB. Decided with the owner (2026-11-29):
our own background map; one read of the download; one table for the fork's
OpenStreetMap objects; Agence ORE's lines and pipelines as a tile file; tower numbers
worked out each build (no register); building numbers made at build, into the
background map. Points of interest (poi-search.md) come last, on the result.

## Today (measured 2026-11-24)

Database 8.4 GB; files about 92 GB (photos 45 GB, terrain 5.2 GB, background map
5.1 GB).

1. **Our OpenStreetMap download** (France, 5.1 GB), read four times a build: the
   main import (upstream's infrastructure tables; the fork's `osm_site` 245,583 rows,
   `osm_place` 306,946), buildings' names (`osm_building_name` 463,239, two osmium
   passes), interiors (`osm_indoor` 258,237, one pass), railways and taxiways (offline
   maps). Built from them: sites (`site_feature` 207,247), the power grid, tower
   numbers (1.5 million), stats, the search (`search_feature` 617,016).
2. **A second OpenStreetMap, the background map** (Protomaps' daily build, another
   date): drawn; read for buildings (outlines, ids, numbers worked out when asked,
   copies) and points of interest.
3. **Extra data:** Agence ORE (lines 14,810,909: 4.3 GB; pipelines 4,272,918:
   1.1 GB; substations 785,407: 130 MB), Géorisques ICPE (41,187: 25 MB), communes
   and neighbourhoods (501 MB).
4. EEZ boundaries (83 MB). 5. Terrain and photos. 6. Wikidata.
7. My layers and accounts; the tower numbers' register (1.6 million rows, 183 MB).

Problems: two OpenStreetMap dates; the download read four times; one object in
several tables, told apart by name and distance; Agence ORE most of the database;
two numberings (towers stored, buildings worked out at run time).

## After

| Comes from | Where | What |
|---|---|---|
| Our OpenStreetMap download, one date | main import (Imposm), upstream's tables | power, telecoms, oil and gas, water: unchanged |
| | `osm_object`, one row per object | sites' objects, places, named buildings, interiors' pieces, points of interest: the fork's views of it |
| | built from those | sites, power grid, tower numbers (each build, no register), stats, the search |
| | `<region>.pmtiles`, made by our build | the background map, with its buildings' numbers |
| Agence ORE | `fr-agence-ore.pmtiles` | lines and pipelines (drawn, copied) |
| | `extra` schema | substations (searched); working tables only while importing |
| Géorisques, communes, EEZ, terrain, photos, Wikidata, My layers | as today | |

Reads of the download per build: two (the used file, Planetiler) instead of five.
Database: about 2.7 GB instead of 8.4. Files: the background map about 0.3 to
0.5 GB bigger (its numbers), Agence ORE's file 0.5 to 1 GB, the used file 1.5 GB
(in downloads, made again each build).

## Steps

Each step ends with the app working and shipped; the order matters (each later
step reads one OpenStreetMap date).

### 1. Our own background map (3 days)

- **Planetiler with Protomaps' own profile** (github.com/protomaps/basemaps,
  `tiles/`, BSD: the code of Protomaps' daily build), pinned to a release, in Docker
  (Java): `<region>.pmtiles` from our download, the same layers, fields and ids as
  today's file: the style, buildings, copies, 3D, the interiors' tint keep working.
- A build step after the import (`build/steps.sh`), replacing the download of
  Protomaps' regional extract; `world.pmtiles` (zoomed out, the rest of the world)
  stays downloaded. The zoomed-out companion (`<region>.zoomed-out.pmtiles`) and
  the railways' and taxiways' cuts made from our file or the used file (step 3).
- **Checked** on Luxembourg, then on an area of France: the same layers, kinds and
  building ids as Protomaps' file (a test), the map looked at.
- Measured: time and memory for France (Planetiler's own figures suggest well under
  an hour on 8 cores; 31 GB is enough).

### 2. Building numbers made at build (2½ days)

- In the Planetiler profile, our own small addition (Java, its own tests, in CI;
  decided with the owner: Python would have to read every building's shape a second
  time, from the built tiles or the download, 30 to 60 minutes more per build for
  France, where Planetiler already has them, a few minutes):
  every building's point collected by numbering area (the communes' and
  neighbourhoods' outlines, exported from the extra data before Planetiler runs),
  slivers set apart (narrower than 1.5 m or under 2 m²); once all are read
  (Planetiler's `finish` step), each area numbered in today's order (bands of 100 m
  from the north, alternating) and written as a `building_numbers` layer (prefix and
  number on a point inside each building) at zoom 15; slivers marked in that layer
  (`sliver`: Protomaps' buildings layer stays theirs), so the map leaves them out of
  the flat buildings.
- The map reads the numbers from the tiles: shown at once, nothing asked of the
  backend. A building's card and a copy's name read its number from the tile.
- The search by number ("STR-NEU-451"): the area from its code, its tiles read for
  that number (one area, a few dozen tiles: about a second).
- **Removed:** the backend's numbering (`building_numbers/areas.py`,
  `numbering.py`, `buildings.py`'s slivers, the routes) and the frontend's numbers
  fetch: the numbering rules live in one place, the profile.
- **Checked:** the same numbers as today's on the same buildings (Petite France,
  Molsheim: a test against the current code's output, before it's removed).
- The numbers hold from one build to the next while an area's buildings don't
  change; the background map is part of each build.
- Size: the background map about 0.3 to 0.5 GB bigger (50 million numbered points
  in France, a few bytes each in tiles), a few minutes more per build.

### 3. One read of the download (½ day)

One osmium pass keeping everything the imports need (upstream's filter as
`osm_filter.py` makes it, plus named objects, the sites' keys, places, indoor, level,
repeat_on) into `<region>-used.osm.pbf` (about 1.5 GB for France), read by the
main import and by step 4's loader. Planetiler reads the whole download.

### 4. One table for the fork's OpenStreetMap objects (3 days)

- `osm_object`: every object the fork uses, once, by its OpenStreetMap id
  ("w4487769"): name, the tags the fork reads (a short list, jsonb), a point inside
  it, its outline where something draws or tests it (sites, rooms, named
  buildings), its floors, its building. Filled by one loader
  (`scripts/osm_objects.py`) from the used file.
- Views of it replace: `osm_site` (sites' keys, same columns: the sites' SQL hardly
  changes), `osm_place`, `osm_building_name`, the interiors' raw pieces (the link to
  buildings stays), and the "What's inside" lists (instead of reading the map's
  tiles).
- `search_feature` reads each object once, with its site kind when it's one: no
  name-and-distance guessing.
- **Checked before switching the sites:** the same 207,247 sites, kind by kind and
  id by id (a script compares both builds); the hand-checked military lists in
  data/local/checks/ unchanged.
- **Removed:** `imposm/sites.py`, `imposm/places.py`, `building_names.py`, the cut in
  `indoor.py`, `background/pois.py`.
- **Done (2026-11-30):** `osm_object` (2,152,653 objects in France, 957 MB: 11
  minutes, two osmium passes, the used file 1.2 GB), `osm_building_name` its view,
  `indoor.py` reading its pieces from it (the old cut had stored 52,000 interior
  pieces twice: closed ways exported as a line and as an area);
  `building_names.py` removed. Imposm keeps reading its own small filtered file (the
  import no slower).
- **The sites' check (2026-11-30), not identical, so the sites and places stay on
  imposm for now:** against `osm_site` (built 2026-10-16), 21,611 more on ours, all
  `shop=convenience` (added to the mapping on 2026-10-31, after that build), and 296
  fewer: 216 gun shops and oil storage sites (taken out of the mapping on
  2026-11-18), and **about 80 relations of `type=site`** (a university's campus, a
  church and its grounds, a group of military works): imposm makes a shape of
  them, osmium's export only of multipolygons and boundaries. **Decided (the owner,
  2026-11-30): their shapes built from their members** (`osm_groups.py`: their areas
  merged, the areas their open lines close, else the lines): 94 groups, the same as
  imposm's on median, larger where imposm cut holes or kept a sliver ("Bâtiment Émile
  Borel" 3 m² in imposm's, the whole building now), 9 military works imposm couldn't
  build. Checked again: every site both had kept its key (245,365); the map's sites
  the same kinds; 61 fewer, 59 of them one thing mapped twice whose other copy is
  now kept (the ids changed), 2 whose outline is broken in OpenStreetMap; the
  21,606 more the convenience stores added since. Places 306,943 (306,946 before).
  `imposm/sites.py` and `places.py` removed, `imposm/main.py` upstream's again.
- Upstream's infrastructure tables stay as they are (merges).

### 5. Tower numbers each build (½ day)

Worked out at build from the lines, as now, without the register:
`userdata.tower_ref` and `tower_line_ref` go (183 MB). A tower's number can change
when its line changes in OpenStreetMap.

### 6. Agence ORE as a tile file (2 days)

- At import (`extra_data.py import fr-agence-ore`): downloaded and loaded into
  working tables as now; OpenStreetMap's duplicates removed there (unchanged);
  written out and made into `fr-agence-ore.pmtiles` by **tippecanoe** (Felt's, BSD,
  in Docker), zoom 10 to 14, the same layer names and fields as Tegola's
  (`extra_power_line`, `extra_pipeline`): the style doesn't change, only the
  source; the working tables dropped.
- Served by the backend like the background map (`pmtiles_files.py`), from
  `data/map/offline-maps/` (exports and copies carry it).
- A line's details from the tile, as now; a copy into My layers takes its whole
  shape from the zoom 14 tiles, pieces joined (about 2 cm there).
- Substations stay in the database and Tegola (searched).
- **Measured first on one département:** the file's size (likely 0.5 to 1 GB for
  France) and tippecanoe's time (about 15 minutes for France).
- Given up: SQL on the lines (nothing uses it).
- **Found while starting it (2026-11-30):** the downloads aren't kept (France takes
  3 to 4 hours to download), and an import can be partial (`--only gaz`, one more
  département) or a later `dedupe` against a newer OpenStreetMap. So the lines can't
  live only in the tile file: each part (aerial and underground, HTA and BT, gas
  pipes) is kept, deduplicated, as a compressed file in
  `data/downloads/extra/agence-ore/kept/` (GeoJSON lines, gzip: about 1.5 GB for
  France, instead of 5.5 GB in the database); an import replaces its parts; the
  tile file is made from every part; a `dedupe` loads them into working tables,
  dedupes, writes them back. The menu's counts are kept in `extra.source`.

### 7. Points of interest searched (2 days)

poi-search.md on `osm_object`: by name, name and town, kind and town (French and
English words for the 100 commonest kinds), nearest first; their card (address,
opening hours, phone, website); "What's inside" from the same rows. Car parks and
information boards left out; artworks kept.

## Time

About 13½ days: background map 3, numbers 2½, one read ½, one table 3, towers ½,
Agence ORE 2, points of interest 2.

## Risks and how they're handled

- Protomaps' profile changing: pinned to a release; step 1's check run again when
  it's moved on.
- Planetiler's memory on a larger region: measured on France; the build says what's
  needed before it starts (as the import's space check does).
- The sites' rules on the new table: the identical-output check before switching;
  the old mapping kept until it passes.
- Java in the project: one small addition to the profile, its own tests in CI; the
  rest stays Python and TypeScript.
- Each step's exports: re-exported after each step, as now.
