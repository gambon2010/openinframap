# The missing critical sites (plan, rewritten 2027-01-02)

Asked (spec 10.12, 8.6): container terminals, bridges and tunnels, internet exchange points, satellite
ground stations.

Decided by the user on 2027-01-02:
- **every** road and train bridge is on the map, not a selection;
- road bridges are classed by how much longer the trip is when they're closed;
- a train bridge always counts as "no way through": there is rarely another line to take;
- importance has its own tick boxes, separate for cars and trains;
- bridges are never merged into numbered group markers;
- more sources for terminals, exchanges and ground stations;
- downloads are allowed again.

## Bridges and tunnels

Counted in the OpenStreetMap extract (pieces side by side joined):

| | Bridges | Tunnels |
|---|---|---|
| Roads open to cars, motorway down to residential street | 132,735 | 10,390 |
| Train lines | 16,910 | 2,888 |

Left out unless asked: about 107,000 bridges on farm tracks, footpaths, cycleways and private drives;
metro and tram; lines no longer in use.

### Cars: five levels

Each structure is taken out of the road network and the quickest other way is found. On the 38,214
structures of the main roads (trial; the smaller roads aren't measured yet):

| Level | Main roads | Shown from zoom |
|---|---|---|
| No other way | 914 (includes border bridges, to fix) | 6 |
| 1 hour or more | 365 | 6 |
| 20 minutes to 1 hour | 3,951 | 8 |
| 5 to 20 minutes | 18,239 | 11 |
| Under 5 minutes | 14,724 | 13 |

21 had no result (to fix). Zooms are to be tried on the real map. A structure carrying 50,000 vehicles a
day or more moves up to the "20 minutes to 1 hour" level if it's lower: other streets can't take that
traffic (Fourvière). Its card says which reason applies.

To fix from the trial: bridges over a border say "to Germany" with no time; a structure in several pieces
appears once; the network gets the village and residential streets.

### Trains: all "no way through", ticked by kind of line

High-speed, main, branch, and yards, sidings and factory tracks; tourist lines with branch. The last kind
is apart because a siding's bridge doesn't cut a line. Shown from zoom 7 (high-speed and main), 9 (branch),
12 (the rest), to be tried.

### The card

Name, length, road or line; for a road the extra time ("If closed: about 75 min longer", for a car without
traffic jams), vehicles and lorries a day with the year; for a train line its speed and passenger trains a
day; weight and height limits, year built and structure when known. Unknown stays unknown.

### Sources

| Source | What it adds |
|---|---|
| OpenStreetMap extract (here) | Every structure, its road or line, its outline |
| National road counts (2019; toll motorways 2024) | Vehicles and lorries a day |
| Cerema's Programme national Ponts (2021-2025) | 63,455 town-owned works, about 39,000 of them bridges: size, period, type, 9,501 weight limits |
| Base ouverte des ponts de France (weekly) | 69,195 bridges already matched to OpenStreetMap, 22,684 of them to Cerema's visits. Automatic matching: checked on a sample first |
| SNCF's lines: type, status, top speed | Kind of line, in use or closed (2020-2022) |
| SNCF's road bridges over the tracks (10,257) | Which road bridges also block a train line if they fall |
| SNCF's timetables (GTFS) | Passenger trains a day on each line. No open figure for freight trains by section |

## Looked up place by place

Every candidate from every source, then settled one by one like the military sites, with its source, date
and how sure it is.

**Container terminals** (*Transport hubs*): operator, in use or not, sea / river / rail, capacity.
SNCF's 18 yards (2021), Seine ports' 2026 catalogue (14), the other ports' sites, OpenStreetMap. New:
- Cerema's ITE 3000 (November 2026): 2,837 factory and depot rail sidings with goods, state and frequency;
  15 mention containers or combined transport;
- SNCF Réseau's yearly network statement (its service facilities chapter), the Rail Facilities Portal and
  Railmarket's list: found, not opened yet;
- the ministry counts 46 terminals: the figure to compare our total with.

**Internet exchanges** (*Communications*): exchanges in the building, networks using them.
PeeringDB (52 buildings), Internet Society (23 active). New, both tested:
- IXPDB, fed by the exchanges themselves: 23 in France, with participants and number of sites;
- Packet Clearing House: 20, with opening date and traffic, and overseas ones (Réunion, Guyane).

**Satellite ground stations** (*Communications*): operator, purpose, number of dishes.
Radio register (49 places), OpenStreetMap, ARCEP licences, operators' pages. New:
- CNES's 2026 catalogue of the French space industry;
- the World Teleport Association's certified sites (Rambouillet, Sainte-Assise, Bercenay-en-Othe);
- trade press for the new internet constellations: Telesat at Bercenay-en-Othe (2026), Starlink at
  Villenave-d'Ornon (two other planned sites dropped);
- Wikidata's earth stations: 203 in France, to be sorted.

**Could be added:** submarine cable landings, from TeleGeography's map (27 places in France).

## On the map

- Critical sites gets *Bridges and tunnels* and *Communications*; terminals join *Transport hubs*.
- Bridges and tunnels: a tick box per level under **Cars** and per kind of line under **Trains**, and
  one each for bridges and tunnels.
- No group markers for them. Zooming in brings the lesser levels; close up the structure itself is drawn.
- Search finds named ones. Statuses, notes and My layers work as for any site.

## Steps (each committed and pushed)

1. **The measure**, `scripts/road_structures.py`, on all roads, with tests on a small made-up network; the 50
   most important checked by eye. Packages: `scipy`, `osmium`.
2. **The train bridges**: kind of line, in use or not, trains a day.
3. **The downloads**, as sources of `extra_data.py` (about 70 MB without the timetables).
4. **The three lookups**, with a second check of the doubtful ones.
5. **The SQL**, then **the map** (STYLE first; drawing speed measured with every box ticked).
6. **App checks, docs, one rebuild, one export.**

The measure took 5 minutes for 38,000 structures in the trial, so about 20 for all of them in a full
build; kept between builds.
