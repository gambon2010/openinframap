# Reuse review: parts written before "Reuse before writing" (2026-11-20)

CLAUDE.md's rule (reuse a package, else a larger project's method, before writing
our own) came after much of the fork was written. These are the parts that solve a
known problem with code of our own, what exists, and what was decided (looked at
2026-11-20). Only the fork's own code is concerned: upstream's files aren't changed.

## Replaced

- **Contour smoothing** (`web-backend/src/fork/terrain/contours.py`): a Gaussian
  blur written by hand became SciPy's `gaussian_filter` (OpenTopography smooths the
  elevations with a Gaussian before contouring); the depression and supplementary
  contours follow the USGS's US Topo specifications and FM 3-25.26 (no package
  draws them).

- **The Earth's geometry** (`web/src/fork/core/earth.ts`, `core/geo.ts`): bearings,
  destinations, great circles, circles, path lengths, distances and areas are Turf's
  (`@turf/bearing`, `destination`, `great-circle`, `circle`, `length`, `distance`,
  `area`; same mean radius), the tests unchanged as the check (2026-11-20). Kept
  ours: bearings 0–360 (Turf's −180–180), circles clockwise from north (the range
  rings' labels).

- **The scripts' tile maths, PMTiles headers and download lock** (2026-11-20): the
  scripts got a Python environment (`scripts/pyproject.toml`, uv), so mercantile
  (`offline_maps/tiles.py`), the `pmtiles` package (`offline_maps/pmtiles.py`) and
  `filelock` (`offline_maps/inventory.py`) replaced our code; mypy now checks the
  scripts in CI.

## Looked at, ours kept

- **My layers' drawing** (`map/tools/drawing.ts`; spec 10.62, prototyped 2026-12-01,
  branch `terra-draw-tokml`, commit c99b5e4): Terra Draw 1.40 (active, its MapLibre
  adapter 1.5) draws lines and areas well (closing, refusing a crossing outline,
  taking a point back, finishing after N points). But our one drawing path also
  draws tactical graphics by their control points (the symbol previewed) and
  measurements (their lengths shown), which it can't; so it could only take plain
  lines and areas: none of `drawing.ts` went (224 lines still needed), 140 lines
  were added (a wrapper and wiring), two ways of drawing instead of one, its own
  layers and styling beside our drafts', and the six tests of drawing lines and
  areas impossible (it needs the real map and WebGL; ours run on a fake map).
  Editing (dragging points) would be worse: its store kept in step with ours.
  Taking everything through it would mean reading its in-progress geometry, not a
  documented interface. Ours kept.
- **KML export** (`modules/userlayers/io/formats.ts`; spec 10.63, looked at
  2026-12-01): `@placemarkio/tokml` 0.4 writes names, descriptions and extended data
  (folders too), but no styles at all: files would lose their colours and line widths
  in Google Earth and other programs (they'd still come back whole into My layers).
  Putting the styles back would mean editing its output, more code than the 75 lines
  of ours it would replace. Ours kept; GPX stays ours too (no maintained writer).

- **PMTiles reading in the backend** (`background/__init__.py` `Archive`, reused by
  `terrain/files.py`): the `pmtiles` package's `Reader` re-reads the header and
  decodes the directories on every tile, with no cache: 5.2 ms a tile against 0.01
  ms for ours, warm, on France's background map. Ours uses the package's own
  decoding functions (`deserialize_directory`, `find_tile`); only the cache is ours.
  Noted in `Archive`'s docstring.
- **Grouping nearby sites** (`schema/fork/site-points.sql`, `site_points`): integer grid
  cells per tile are the standard grid clustering (`ST_SnapToGrid` would give the
  same cells as points, then grouping by geometry); Supercluster is MapLibre's
  browser-side, hierarchical clustering of GeoJSON, and nothing keeps our per-kind
  counts (the key's hiding needs them).
- **Railways close together drawn as one** (`background_build/close_lines.py`): Planetiler's
  `FeatureMerge.mergeLineStrings` joins lines end to end, not side by side; nothing
  found collapses parallel tracks. Noted in its docstring.
- **Buildings zoomed out** (`background_build/zoomed_buildings.py`): we keep each building
  big enough to see (Planetiler's minimum pixel size, as an area); Planetiler's
  `mergeNearbyPolygons` merges buildings into blocks, what the background map's own
  tiles already do and what this replaces. Cited in the code.
- **Retries** (`scripts/netsafe.py`): linear waits, gentler than urllib3's `Retry`
  (exponential); and `safely` wraps any call (Docker runs too), not only HTTP
  requests, waiting for a lost connection to come back: urllib3's `Retry` can't do
  that. Cited in the code.
- **Hiding key rows by filter** (`web/src/fork/ui/key/feature-hider.ts`): MapLibre has
  no per-value toggle; legend plugins hide whole layers only.
- **Contour lines from coarser zooms** (maplibre-contour's `overzoom`): tried against
  the fragments on flat ground; it changed nothing (the background map's buildings
  were cutting the lines), so not kept.

## Second pass (2026-11-20): candidates, not changed yet

Most to gain first; each waits for the owner's go.

| Part | What we wrote | What exists | Proposal | Size |
|---|---|---|---|---|
| Merging others' saved changes with yours (`state/merge.ts`, `reconcile.ts`) | A field-by-field three-way merge | CRDTs (Yjs, Automerge) | Keep: a CRDT would change the whole sync design, which the owner wants to discuss first (live sharing is in the backlog) | — |
| The tooltip and the right-click menu (`ui/tooltip.ts`, `context-menu.ts`) | Positioning by hand | Floating UI | Keep: little to gain for two small pieces | — |

## Already reused (no change)

LOOM for tram and metro lanes; Planetiler's way of drawing roads zoomed out
(`zoomed_roads.py`); osmium for OpenStreetMap extracts; pmtiles (go and Python) for
tile files; `mapbox_vector_tile`; contourpy (marching squares); SciPy; polygon-clipping;
mgrs; magvar; togeojson; jsPDF; the armyc2 renderer for military symbols; PostGIS
and `pg_trgm` for search; MapLibre's hillshade and terrain; Horn's slope (GDAL's
`gdaldem slope` method).

## Our own, nothing to reuse

Domain rules with no library: military site names (`site-rules.sql`), power line
tracing and tower numbering (`line_trace/`, `tower_numbers/`), stand lead-ins
(`stand_lead_ins.py`), the offline maps menu (`ui.py`, `offers.py`), vector tile
layers taken apart undecoded (`mvt.py`: decoding with `mapbox_vector_tile` was the
slow part it replaced).
