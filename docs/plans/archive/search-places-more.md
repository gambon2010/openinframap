# Searching streets, communes by code, neighbourhoods, waters, bridges, tunnels, peaks (plan, 2026-11-30)

Asked (spec 10.113, the first part): find in the search box streets by name; communes
by INSEE code or postcode; neighbourhoods by name or code; rivers, lakes, bridges,
tunnels (dams are sites already); peaks and passes. The rest of 10.113 (addresses,
parcels, distance markers, SIRENE...) is not in this plan.

**Done 2026-11-30** (docs/HISTORY.md, "Streets, waters, bridges, tunnels, peaks").
Different from below: the raw pieces stay in the database (the grouping runs again
after a SQL change or a communes import), simplified (768 MB); a street's pieces
within 100 m, a river's within 3 km, a bridge's within 1 km (not touching: gaps were
common); rivers grouped by name, not by their relation; the extent stored as four
numbers; rivers, lakes and peaks ranked with the big places; 2.1 million results,
not 1.3; an export 538 MB larger, not 300 MB. Decided: all roads and paths, all
streams, La Poste's postcodes.

## What there is (measured 2026-11-30, France extract of the 2026-11-30 build)

Named objects cut from the extract (osmium, two passes: named, then these keys; 17
minutes, 663 MB):

- **Streets:** 4,595,995 named `highway` ways, mostly residential 1,519,416,
  unclassified 633,234, tertiary 518,858, secondary 389,582, track 371,413,
  service 336,808, primary 235,688, path 212,445, footway 124,874; then
  living_street, pedestrian, cycleway, motorway, trunk, steps... A street is mapped in
  pieces (every junction, bridge, change of speed): "Rue de la Gare" in Molsheim is
  several ways, and there are thousands of streets of that name in France.
- **Waters:** named waterways: stream 290,459, river 43,461, canal 19,052, ditch
  10,259, drain 7,230; named `natural=water` (lakes, ponds, reservoirs): 24,528 ways
  and 2,370 relations. A river is hundreds of pieces; the large ones also have a
  `type=waterway` relation grouping them.
- **Bridges and tunnels:** 130,256 named ways with `bridge=*` and 139,238 with
  `tunnel=*`: the road's name, as the bridge itself has a name only on 1,448
  (`bridge:name`), 1,156 for tunnels (`tunnel:name`), and 2,227 bridge outlines
  (`man_made=bridge`, named).
- **Peaks and passes:** 23,011 named peaks, 543 volcanoes, 6,668 saddles (nodes),
  4,106 `mountain_pass=yes` points, most with `ele`.
- **Communes and neighbourhoods** are in the database already, with France's extra
  data: `extra.commune` 34,791 (INSEE code, name, short code "STR"),
  `extra.neighbourhood` 9,878 (IRIS "grand quartier" code 6748224, name "Neudorf
  Sud", short code "NES"; the building numbers read them: "STR-NES-12").
- **Postcodes** aren't anywhere yet. La Poste's *Base officielle des codes postaux*
  (data.gouv.fr, CSV, 1.5 MB, updated at least once a year) gives each commune's
  INSEE code and postcodes (one commune can have several; Paris, Lyon and Marseille by
  arrondissement; a postcode can cover several communes). Its licence is to confirm
  on its page before use (reuses cite it under Licence Ouverte).
- **Today's search** (`web-backend/src/fork/search/`): places, sites and
  infrastructure, points of interest, tower and building numbers; a result is a point
  the map flies to at zoom 14 (`web/src/search/search.ts`).

## What others do (reuse before writing)

- **Nominatim** (OpenStreetMap's geocoder) makes a street of the named highway ways,
  each linked to the area it's in ("parent"), and merges the pieces that share a name
  and parent; peaks and passes are plain named points with their `ele`; rivers come
  from their `type=waterway` relation where there is one. This plan follows that:
  pieces grouped by name and commune, rivers by relation first.
- **Photon** (built on Nominatim's data) would do it all, addresses too. Looked at
  again 2026-11-30: GraphHopper's weekly dumps (Photon 1.0) import without Nominatim,
  per country from the Europe dump (13.4 GB; France 1.6 GB); but it's a Java service
  holding its heap (about 1–2 GB for France, an estimate) all the time it runs,
  which the owner doesn't want. **Nominatim** runs on PostgreSQL (no memory of its
  own) but is a separate database of tens of GB and an import of hours; **Pelias**,
  **Mimir** (Elasticsearch) and **addok** (Redis: the whole index in memory) hold
  more. Our own tables in the database already running hold no memory beyond it.
  The app can still use a Photon server (`VITE_PHOTON_URL`).
- **Grouping pieces:** PostGIS's `ST_ClusterDBSCAN` with a distance of 0 joins
  touching pieces (the made bases use it already, `site-parts.sql`): two streets
  of one name in one commune that don't touch stay two.

## Proposed

1. **The loader cuts these too** (`scripts/osm_objects.py`, its second pass): named
   highways, waterways, waters, bridges, tunnels, peaks and passes, into a build-only
   table `osm_named_way` (name, kind, its `highway`/`waterway`/`natural` value,
   `ele`, `wikidata`, `bridge:name`/`tunnel:name`, geometry). Not into `osm_object`:
   only the search needs them, grouped; the table is emptied once they are (it
   would add about 1 GB to exports).
2. **Grouped for the search** (a new `schema/fork/search-places.sql`, after
   `search.sql`), into `search_place_more` (name, kind, detail, commune code, a
   point, the extent):
   - a **street**: the touching pieces of one name in one commune (a street on two
     communes is two results, each "Rue X, Commune"); its kind the most important
     `highway` value among them ("Road", "Path", "Motorway" in the labels);
   - a **river or canal**: its `type=waterway` relation (`osm_groups.py` already
     makes shapes from members), else touching pieces of one name (and one
     `wikidata` when tagged); a **stream** the same, ranked below; a **lake**: the
     named water area;
   - a **bridge**: a `man_made=bridge` outline, a `bridge:name`, or a named way on a
     bridge whose name says it's one ("Pont", "Viaduc", "Passerelle", "Bridge",
     "Brücke"), not every road stretch on a bridge (the Rue de la Gare over a
     stream isn't "a bridge" to search for); **tunnels** the same ("Tunnel",
     "Souterrain");
   - a **peak, volcano, saddle or pass**: its point, its altitude the detail
     ("2,962 m").
   About 1.3 million rows for France (an estimate: the BAN counts about that many
   streets), with trigram indexes as `search_feature` has.
3. **Communes by code and postcode** (France, with the extra data): `extra.commune`
   gets its postcodes from La Poste's file (a new extra-data source,
   `scripts/extradata/postcodes.py`, kept in `data/downloads/extra/`). A query of
   five digits (or 2A/2B and three) is looked up as an INSEE code and as a
   postcode: "67482 · Strasbourg, commune (INSEE)", "67000 · Strasbourg, postcode"
   (one row per commune it covers).
4. **Neighbourhoods by name or code:** `extra.neighbourhood` searched by name
   ("Neudorf"), by its IRIS group code ("6748224") and by its short codes as the
   building numbers write them ("STR-NES"): "Neudorf Sud · Neighbourhood,
   Strasbourg". The places search already has OSM's `place=neighbourhood` points;
   one of the same name within 1 km is shown once (the extra data's, which has an
   outline).
5. **The backend** (`web-backend/src/fork/search/`): one new search per kind of
   source (`streets.py` for `search_place_more`, `communes.py` for codes and
   neighbourhoods), ranked with the rest (`ranking.py`): exact before prefix before
   word, then "name + town" ("rue de la gare molsheim", as for points of interest),
   then the nearest to the map's centre (thousands of "Rue de la Gare"). Big places
   still rank above streets with an equally good match.
6. **The frontend:** each new kind labelled in the results ("Street", "River",
   "Lake", "Bridge", "Tunnel", "Peak · 2,962 m", "Pass", "Commune · INSEE 67482",
   "Postcode", "Neighbourhood"; `locales/en.json`), and the map fits the result's
   extent when it has one (a street, a river, a commune) instead of flying to zoom 14
   (a hook in the search module: `searchSelected`, after upstream's `flyTo`).

## To decide (the owner)

- **Which roads are streets:** every named highway (paths, tracks and footways too:
  "Sentier des Douaniers", "Chemin de la Croix") ranked below roads, or roads only?
  Proposed: all, ranked so.
- **Streams:** the 290,000 named streams too (ranked below rivers), or rivers, canals
  and lakes only? Proposed: all.
- **A street picked:** the map fits it (proposed); the whole street drawn as a
  highlight comes with 10.108 (whole features on select).
- **Outside France:** streets, waters, bridges, tunnels and peaks work for any
  region (OpenStreetMap); INSEE codes, postcodes and neighbourhoods are France's
  (extra data).
- **Postcodes from La Poste** (proposed, once its licence is confirmed), or from the
  `postal_code` tags of OSM's commune boundaries (no download, but not on every
  commune).

## Size and time (estimates, to check in step 1)

- Loader: the second pass keeps these keys too; a few minutes more (the measuring
  pass above took 17 minutes on its own, reading the whole extract twice; the loader
  reads it already).
- Grouping: 4.6 million street pieces joined to their commune and clustered: about
  10 minutes on France (to measure; `ANALYZE` after each temp table, no `IN
  (subquery)`, constant distances: the build's SQL rules).
- Database: about 300 MB more (the grouped rows and their indexes); exports the same.
- A search stays under 100 ms (trigram indexes; nearest-first on the matches only).

## Steps and time

1. The loader's new kinds and `osm_named_way`; measure the pieces and the time on
   France (half a day).
2. `search-places.sql`: streets, waters, bridges, tunnels, peaks grouped; checked on
   Luxembourg and France (Molsheim's Rue de la Gare one result; the Rhine one river;
   the Pont de Normandie; the Tunnel du Mont-Blanc; the Barre des Écrins with its
   altitude) (a day).
3. Postcodes (extra data) and the code searches; neighbourhoods by name and code
   (half a day).
4. The backend's searches and ranking, with tests (query kinds: a postcode, an INSEE
   code, Corsica's 2A004, a short code "STR-NES", a street with its town) (a day).
5. The frontend's labels and fitting the extent; checked in the app (half a day).
6. Docs: SPECIFICATIONS, FORK_ARCHITECTURE (the new SQL file, table and source),
   LOCAL_DEVELOPMENT (what the search finds), HISTORY; the plan archived.

About four days in all.
