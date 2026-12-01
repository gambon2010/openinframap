# Searching addresses, codes and markers; a kind near a place (plan, 2026-12-01)

Asked (spec 10.113, the rest; the first part, streets to peaks, done 2026-11-30): find
in the search box addresses; cadastral parcels; road distance markers; railway
kilometre points and level crossings; motorway exits; airports by ICAO/IATA code;
antennas by their ANFR number; IGN 1:25 000 sheets; companies (SIRENE); and search
"a kind near a place", only what's in view, and the recent searches. Not started.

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
| Addresses | Base Adresse Nationale (adresse.data.gouv.fr), CSV, nightly | 948 MB for France (11.5 MB for the Bas-Rhin) | about 26 million (339,097 in the Bas-Rhin): number, street, postcode, commune, point, its parcels |
| Cadastral parcels | Etalab's cadastre (cadastre.data.gouv.fr), GeoJSON per département, quarterly | 169 MB for the Bas-Rhin; about 14 GB for France | about 100 million (1,587,096 in the Bas-Rhin): id (commune, prefix, section, number), outline, area |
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

1. **The loader** (`scripts/osm_named_ways.py`, the same read of the extract) keeps
   these points too, as new kinds of piece: `road_marker` (its `ref`: the road, and
   `distance`: "D 422 PR 12"), `rail_marker` (`railway:position`: its line from the
   way it's on, "PK 412.3"), `level_crossing` (its `ref`, "PN 12", the line it's on),
   `motorway_exit` (`ref`: "Sortie 4", its `name`, the motorway's `ref`).
2. **Grouped and searched with the streets** (`search-places.sql`,
   `search/streets.py`): by what a person types: "D422 PR 12", "PR 12 D422", "PK
   412", "PN 12 Molsheim", "sortie 4 A35", "exit 4 A35"; read by a small query parser
   (`search/markers.py`: a road's number, a marker's), each its own kind in the
   results ("Distance marker · D 422, PR 12").
3. **Airports by code:** the sites' search (`search.sql`) takes their `icao` and
   `iata` tags: "LFST", "SXB" find Strasbourg-Entzheim.

### B. In the search box itself (no data)

4. **Recent searches:** the last 10 picked, shown when the empty box gets the focus
   (kept per browser: `localStorage`, a convenience).
5. **Only what's in view:** a toggle beside the box; the backend gets the map's
   bounds and keeps what's inside (each search's SQL takes an optional box).
6. **A kind near a place:** "pharmacie près de Molsheim", "hospital near Colmar",
   "gendarmerie à Sélestat": the kind's words (the points of interest's and the
   sites' French and English words) and a place (found as the search finds one),
   then that kind nearest the place, within 20 km, the nearest first.

### C. Extra data (downloaded, optional, chosen like the others)

New extra-data sources (`scripts/extradata/`), each offered for the regions it
covers, each in its own table, searched by its own file in `search/`:

7. **Addresses** (BAN): "12 rue de la Gare Molsheim", "12 rue de la gare 67120": a
   number and its street (the street found as now), the address's point. Stored per
   street: about 2.5 GB in the database for France (an estimate: 26 million rows,
   number, suffix, street, point), about 500 MB more in an export.
8. **Antennas and radio sites** (ANFR): 199,290 supports (masts, roofs, towers) with
   their 2.46 million transmitters' systems. On the map too, a layer of its own
   ("Radio sites", Telecoms), each support coloured by its main service: mobile
   networks; broadcasting (FM, DVB-T, DAB); **radio networks and repeaters** (PMR,
   TETRA: 13,431 supports); railway radio (GSM-R); radio links (FH); maritime,
   aviation, radars. Its card: the operators, systems, height, address, the ANFR
   support and station numbers. Searched by those numbers, an operator, or "relais
   PMR Molsheim". Amateur radio repeaters aren't in it (licensed apart): the REF's
   list of French repeaters, if it can be downloaded (step 1), as a source of its own.
9. **Companies** (SIRENE, active establishments only): a SIRET or SIREN, or a name
   and town ("Boulangerie Paul Molsheim"), its activity (NAF code's label) and
   address in its card; about 3 GB in the database for France (an estimate).
10. **Cadastral parcels**, per département chosen (not all of France by default:
    14 GB to download, about 100 million rows): "67482 AB 123", "Strasbourg AB 123",
    "AB 123" near the map's centre; the parcel's outline drawn when picked.
11. **IGN 1:25 000 sheets**: "3716 OT", "3816 ET Strasbourg": the sheet's outline
    drawn when picked (once the grid is found, step 1).

### D. More, proposed (the owner to choose)

12. **Localities and lone houses** (OpenStreetMap's `place=locality`,
    `isolated_dwelling`, `farm`; and the BAN's lieux-dits with the addresses): the
    countryside's names a person gives, not kept today.
13. **Named natural features**: forests and woods ("Forêt de Haguenau"), caves,
    springs, glaciers, valleys, cliffs, viewpoints; with the streets to peaks
    (`osm_named_ways.py`).
14. **Coordinates in Lambert-93 and UTM** ("1050000 6840000", "32U 401234
    5381234"): the French grid IGN's maps and surveyors use, and UTM (proj4, a new
    dependency, maintained; the mgrs package the map uses already reads UTM's zones).
15. **OpenStreetMap ids and links** ("way 123456", an openstreetmap.org link) and
    Wikidata ids ("Q12345").
16. **Railway stations by their codes** (UIC, SNCF: OSM's `uic_ref`, `ref:SNCF`).
17. **Military units by their names** ("2e REP" finds Camp Raffalli, "1er RPIMa"
    the Citadelle de Bayonne): from the sites' names and an alias list kept with the
    overrides.

## Decided (the owner, 2026-12-01)

All of part C, and the ANFR's radio sites on the map too (with the repeaters).

## To decide (the owner)

- **Parcels**: per département chosen (proposed), or all of France (measured below:
  11.6 GB in the database, 2.2 GB in an export, 14 GB of downloads kept for the
  outlines).
- **Companies**: active ones only (proposed), or every one ever registered.
- **"Near"**: 20 km at most (proposed), or the place's département.

## Size (measured 2026-12-01 on the Bas-Rhin and all of the ANFR's, scaled to France)

| What | In the database | In an export | Downloads kept |
|---|---|---|---|
| Part A (markers, exits, crossings, codes) | about 20 MB | a few MB | none |
| Addresses (26 million) | 3.6 GB as loaded; about 2.5 GB with streets stored once | about 0.5 GB | 0.9 GB |
| Antennas, radio sites | 48 MB | 5 MB | 65 MB |
| Companies (active) | about 3 to 4 GB (not measured) | about 0.6 GB | 3.8 GB |
| Parcels, per département | about 180 MB (id, area, point; the outline read from the département's file when picked) | about 35 MB | about 170 MB |
| Parcels, all of France | about 11.6 GB | about 2.2 GB | about 14 GB |
| IGN sheets | under 1 MB | under 1 MB | small |

Parcels with their outlines in the database would take 39 GB for France (614 MB
for the Bas-Rhin): not proposed. Everything in all of France: about 18 to 20 GB in
the database, about 3.5 GB more per export; without the parcels (one département
instead): about 7 GB and 1.2 GB. Nothing held in memory: all in PostgreSQL.

## Steps and time

1. Measure what's missing (level crossings' and exits' refs, the antennas' count);
   find IGN's sheet grid (half a day).
2. Part A: the loader's markers, their search and parser, airports' codes; tests of
   the parser ("D422 PR12", "PR 12 D 422", "sortie 4 A35") (a day).
3. Part B: recent searches, in view, a kind near a place, with tests (a day).
4. Part C, each source chosen: its download and table, its search, its card, tests
   (half a day each; parcels a day).
5. Docs: SPECIFICATIONS, FORK_ARCHITECTURE, LOCAL_DEVELOPMENT, HISTORY; the plan
   archived.

Parts A and B about two days; part C half a day to a day per source.
