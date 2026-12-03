# Searching addresses, codes and markers; a kind near a place (plan, 2026-12-01)

Asked (spec 10.113, the rest; the first part, streets to peaks, done 2026-11-30): find
in the search box addresses; road distance markers; railway
kilometre points and level crossings; motorway exits; airports by ICAO/IATA code;
antennas by their ANFR number; IGN 1:25 000 sheets; companies (SIRENE); and search
"a kind near a place", only what's in view, and the recent searches. Done
(2026-12-01 to 2026-12-02); the cadastral parcels dropped (below), the Army's schools
not added.

## What there is (measured 2026-12-01)

**In France's OpenStreetMap extract** (osmium, 13 minutes):

| What | OSM | Count | With its number |
|---|---|---|---|
| Road distance markers (PR) | `highway=milestone` | 24,200 | 21,354 `distance`, 28,327 `ref` among all of these |
| Railway kilometre points (PK) | `railway=milestone` | 13,807 | 14,260 `railway:position` (12,175 exact) |
| Level crossings | `railway=level_crossing` (roads), `railway=crossing` (paths) | 29,702 + 13,672 | `ref` on some (to count in step 1) |
| Motorway exits | `highway=motorway_junction` | 8,669 | `ref` (the exit's number), `name` on some |
| Airports' codes | `aeroway=aerodrome` | 746 aerodromes, already sites | 443 `icao`, 123 `iata` |

**Outside it** (all published by the State, updated regularly):

| What | Source | Download | Rows |
|---|---|---|---|
| Addresses | Base Adresse Nationale (adresse.data.gouv.fr), CSV, nightly | 948 MB for France (11.5 MB for the Bas-Rhin) | about 26 million (339,097 in the Bas-Rhin): number, street, postcode, commune, point |
| Antennas | ANFR's installations over 5 W (data.gouv.fr), monthly | 65 MB zip | supports (their numbers, the ones Cartoradio shows), antennas, transmitters, bands |
| Companies | INSEE's SIRENE: establishments (2.2 GB Parquet), their locations (825 MB), their companies' names (722 MB) | 3.8 GB | about 40 million establishments, about a third active |
| IGN 1:25 000 sheets | IGN's sheet grid (tableau d'assemblage) | to find (step 1) | about 2,000 sheets |

**The search today:** places, sites, infrastructure, points of interest and rooms,
streets to peaks, communes by code and postcode, neighbourhoods, tower and building
numbers, coordinates and MGRS; one query, every kind ranked together
(`web-backend/src/fork/search/`).

## Proposed

Three parts, smallest first; each works without the others.

### A. From OpenStreetMap: markers, exits, codes (no new download)

1. ✅ **The loader** (done 2026-12-02 in `scripts/osm_markers.py`, the same read of the
   extract; the numbered main roads and railways kept too, `osm_ref_way`, for the
   points that don't name theirs) keeps
   these points too, as new kinds of piece: `road_marker` (its `ref`: the road, and
   `distance`: "D 422 PR 12"), `rail_marker` (`railway:position`: its line from the
   way it's on, "PK 412.3"), `level_crossing` (its `ref`, "PN 12", the line it's on),
   `motorway_exit` (`ref`: "Sortie 4", its `name`, the motorway's `ref`).
2. ✅ **Searched** (done 2026-12-02: `search-markers.sql`, `search/markers.py`; not grouped with the streets) (`search-places.sql`,
   `search/streets.py`): by what a person types: "D422 PR 12", "PR 12 D422", "PK
   412", "PN 12 Molsheim", "sortie 4 A35", "exit 4 A35"; read by a small query parser
   (`search/markers.py`: a road's number, a marker's), each its own kind in the
   results ("Distance marker · D 422, PR 12").
3. ✅ **Airports by code** (done 2026-12-01, `search/airports.py` reading the sites' tags): the sites' search (`search.sql`) takes their `icao` and
   `iata` tags: "LFST", "SXB" find Strasbourg-Entzheim.

### B. In the search box itself (no data)

4. ✅ **Recent searches** (done 2026-12-01): the last 10 picked, shown when the empty box gets the focus
   (kept per browser: `localStorage`, a convenience).
5. ✅ **Only what's in view** (done 2026-12-01): a toggle beside the box; the backend gets the map's
   bounds and keeps what's inside (each search's SQL takes an optional box).
6. ✅ **A kind near a place** (done 2026-12-01): "pharmacie près de Molsheim", "hospital near Colmar",
   "gendarmerie à Sélestat": the kind's words (the points of interest's and the
   sites' French and English words) and a place (found as the search finds one),
   then that kind nearest the place, the nearest first, within a distance: the
   default set in Settings → Search (20 km at first), or typed in the query for
   that search ("pharmacie à 5 km de Molsheim", "hospital within 50 km of Colmar").

### C. Extra data (downloaded, optional, chosen like the others)

New extra-data sources (`scripts/extradata/`), each offered for the regions it
covers, each in its own table, searched by its own file in `search/`:

7. ✅ **Addresses** (BAN; done 2026-12-01, `docs/HISTORY.md`): "12 rue de la Gare Molsheim", "12 rue de la gare 67120": a
   number and its street (the street found as now), the address's point. Stored per
   street: about 2.5 GB in the database for France (an estimate: 26 million rows,
   number, suffix, street, point), about 500 MB more in an export.
8. ✅ **Antennas and radio sites** (ANFR; done 2026-12-01: 93,432 supports with a
   transmitter, a layer under Infrastructure, `docs/HISTORY.md`): 199,290 supports (masts, roofs, towers) with
   their 2.46 million transmitters' systems. On the map too, a layer of its own
   ("Radio sites (ANFR)", Infrastructure), each support coloured by its main service: mobile
   networks; broadcasting (FM, DVB-T, DAB); **radio networks and repeaters** (PMR,
   TETRA: 13,431 supports); railway radio (GSM-R); radio links (FH); maritime,
   aviation, radars. Its card: the operators, systems, height, address, the ANFR
   support and station numbers. Searched by those numbers, an operator, or "relais
   PMR Molsheim". Amateur radio repeaters aren't in it (licensed apart): the REF's
   list of French repeaters, if it can be downloaded (step 1), as a source of its own.
9. ✅ **Companies** (done 2026-12-01, `docs/HISTORY.md`; SIRENE, every establishment ever registered, about 40 million): a
   SIRET or SIREN, or a name and town ("Boulangerie Paul Molsheim"), its activity
   (NAF code's label) and address in its card, and its state in plain words ("Open
   since 2012", "Closed in 1995"). A closed one comes after the open ones as good a
   match, its line saying so ("closed in 1995"); Settings → Search can hide them
   (shown at first). About 10 GB in the database for France (an estimate).
10. ✅ **IGN 1:25 000 sheets** (done 2026-12-01 with IGN's current numbers, "097_028";
    the classic ones aren't published as open data, `docs/HISTORY.md`): "3716 OT", "3816 ET Strasbourg": the sheet's outline
    drawn when picked (once the grid is found, step 1).

### D. More

11. ✅ **Localities and lone houses** (done 2026-12-02; BAN's lieux-dits not added: OpenStreetMap's 503,704 localities) (OpenStreetMap's `place=locality`,
    `isolated_dwelling`, `farm`; and the BAN's lieux-dits with the addresses): the
    countryside's names a person gives, not kept today.
12. ✅ **Named natural features** (done 2026-12-02): forests and woods ("Forêt de Haguenau"), caves,
    springs, glaciers, valleys, cliffs, viewpoints; with the streets to peaks
    (`osm_named_ways.py`).
13. ✅ **Coordinates in Lambert-93 and UTM** (done 2026-12-02, proj4 in the frontend) ("1050000 6840000", "32U 401234
    5381234"): the French grid IGN's maps and surveyors use, and UTM (proj4, a new
    dependency, maintained; the mgrs package the map uses already reads UTM's zones).
14. ✅ **OpenStreetMap ids and links** (done 2026-12-02) ("way 123456", an openstreetmap.org link) and
    Wikidata ids ("Q12345").
15. ✅ **Military units by their names** (done 2026-12-02: 103 units from French Wikipedia's list, its schools not yet; most barracks are named after a
    person, not their unit: a list of the units and their garrisons, about 300 to
    research, kept beside the site overrides) ("2e REP" finds Camp Raffalli, "1er RPIMa"
    the Citadelle de Bayonne): from the sites' names and an alias list kept with the
    overrides.

## Decided (the owner, 2026-12-01)

All of part C but the cadastral parcels; companies all of them, closed ones too
(marked as such, hidden by a setting); "near" a setting (20 km at first) and typed
in a query when wanted (dropped: 11.6 GB for France as points
alone), and the ANFR's radio sites on the map too (with the repeaters); all of part
D: localities and lone houses, named natural features, Lambert-93 and UTM
coordinates, OpenStreetMap and Wikidata ids, military units by their names. Not
railway stations by their codes (rarely typed). Airports by their codes are in part
A.

## Size (measured 2026-12-01 on the Bas-Rhin and all of the ANFR's, scaled to France)

| What | In the database | In an export | Downloads kept |
|---|---|---|---|
| Part A (markers, exits, crossings, codes) | about 20 MB | a few MB | none |
| Addresses (26 million) | 3.6 GB as loaded; about 2.5 GB with streets stored once | about 0.5 GB | 0.9 GB |
| Antennas, radio sites | 48 MB | 5 MB | 65 MB |
| Companies (all, closed ones too) | about 10 GB (not measured) | about 1.8 GB | 3.8 GB |
| IGN sheets | under 1 MB | under 1 MB | small |

Cadastral parcels, measured too, were dropped: 11.6 GB for France as points alone,
39 GB with their outlines. All of the rest for France: about 13 GB in the database,
about 2.4 GB more per export. Nothing held in memory: all in PostgreSQL.

## Steps and time

1. Measure what's missing (level crossings' and exits' refs, the antennas' count);
   find IGN's sheet grid (half a day).
2. Part A: the loader's markers, their search and parser, airports' codes; tests of
   the parser ("D422 PR12", "PR 12 D 422", "sortie 4 A35") (a day).
3. Part B: recent searches, in view, a kind near a place (with its distance: a
   setting, or typed), Settings → Search (its distance, closed businesses), with
   tests (a day and a half).
4. Part C, each source: its download and table, its search, its card, tests (half a
   day each; the radio sites' map layer half a day more).
5. Part D: localities, lone houses and natural features with the loader (half a
   day); Lambert-93 and UTM (proj4) and the ids, with tests (half a day); the
   military units' list researched and searched (a day and a half).
6. Docs: SPECIFICATIONS, FORK_ARCHITECTURE, LOCAL_DEVELOPMENT, HISTORY; the plan
   archived.

Parts A and B about two and a half days; part C about two and a half days (four sources and
the radio sites' layer); part D about two and a half days.
