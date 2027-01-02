# The missing critical sites (plan, 2027-01-02)

Asked (spec 10.12, 8.6): what the critical sites still lack: container terminals, the bridges
and tunnels traffic has no easy way around, internet exchange points, satellite ground stations.

**In short.** Three of the four are plain lists of places to put on the map. The fourth, bridges and
tunnels, needs a choice first: there are 38,000, and no data says which matter. "How much longer
is the way around if it's closed?" is only a way to tell the important ones from the ordinary ones;
it isn't a feature asked for, and needn't be shown.

Agreed (2027-01-02): two new groups, *Bridges and tunnels* and *Communications*; terminals in *Transport
hubs*; tick boxes and search for all; the three downloads; a deeper search, place by place, for
terminals, exchanges and ground stations. Not decided: how bridges are chosen (below).

## What there is (France, measured 2027-01-02)

| | Source | What it gives |
|---|---|---|
| Bridges and tunnels | The OpenStreetMap extract, here already | 49,235 pieces on main roads, 38,214 structures once the two carriageways are joined. Nothing says which matter: it's computed (below) |
| Traffic | Ministry's yearly counts (`trafic-moyen-journalier-annuel-sur-le-reseau-routier-national`, data.gouv.fr) | Vehicles a day and the share of lorries, by section: 2019 for the whole national network (5 MB), 2024 for the toll motorways. Nothing for the départements' roads |
| Rail-road terminals | SNCF's list (`chantiers-de-transport-combines`) | 18 yards (a line per track: 109), placed, with their cranes and track lengths. Of 2021; not those in ports nor private |
| Container terminals in ports | OpenStreetMap | About 10 tagged: most are missing or drawn as plain port land |
| Internet exchanges | PeeringDB's public API | 226 data centres, 52 with an exchange in them (51 placed), how many exchanges and networks each has |
| Ground stations | ANFR's radio register, here already | Satellite transmitters grouped within 1.5 km: 49 places, about 10 of them real centres (Rambouillet, Bercenay-en-Othe, Sainte-Assise, Issus-Aussaguel, Lannion, Toulouse). The others are mostly Météo France's single mountain beacons. OpenStreetMap adds 232 dishes, in 10 groups |

## Bridges and tunnels: closed, how much longer?

For each structure on a motorway, trunk, primary or secondary road: take it out of the road network
(down to the small country roads) and find the quickest other way between its two ends. The extra
minutes are its importance. Tried on all of France (2 min 20 for the network, 4 min 40 for the
measure), it finds what one expects, without being told:

| Closed | Extra time |
|---|---|
| Île de Ré, Île d'Oléron, Fréjus | No other way |
| Saint-Nazaire | 75 min |
| Brotonne | 52 min |
| Tancarville, Normandie, Millau | 32 to 35 min |
| Pont de Cheviré (Nantes) | 10 min |
| Fourvière (Lyon) | 2 min |

The last one is the limit: in a city another street is always near, but it can't carry the traffic.
So a structure is kept if:

1. **closing it costs 20 minutes or more**, and it's at least 50 m long (100 m on a secondary
   road, else every culvert in the mountains is kept): 811 structures, 184 of them an hour or more;
2. **or it's 1 km long or more**: 78 others, most of the big city tunnels;
3. **or it carries 50,000 vehicles a day or more** (the counts) and is at least 300 m long. To be
   counted when the traffic file is read: the limit moves if there are too many.

Its details: extra time if closed (said to be for a car, without traffic jams), length, road, vehicles
and lorries a day with the year, height and weight limits where mapped. No figure is shown without what
it's worth: "computed" for the detour, the year for the counts.

Known faults of the trial, to fix in step 1:
- the extract stops at the border: bridges over the Rhine and the Mont Blanc tunnel show "no other way".
  They're marked "to Germany", "to Italy", with no time;
- a structure in several pieces (Fréjus, Puymorens) appears twice;
- streets inside villages were left out, so some detours are too long.

Railway bridges and tunnels are left out: a train's detour depends on electrification, gauge and
timetables, which the map doesn't know.

## The other three: looked up place by place

No single list is complete or current, so each of the three is made as the military sites were: gather
every candidate from several sources, then settle them one by one. Each place keeps its source, its
date and how sure it is; one not confirmed isn't shown as fact.

- **Container terminals** (*Transport hubs*). Candidates: SNCF's 18 yards (2021); the Seine ports'
  catalogue (2026, read: 14 terminals at Le Havre, Rouen and around Paris, each with its operator, yearly
  capacity, surface, quays, cranes, rail and river links); the ministry's master plan for combined transport
  (2024; its site refuses automated reading: opened by hand, or done without); each other port's own site (Dunkerque,
  Marseille-Fos, Nantes – Saint-Nazaire, La Rochelle, Bordeaux, and the river ports on the Rhine, Rhône
  and Moselle); OpenStreetMap. For each: in use or not, operator, sea / river / rail, capacity when published, outline.
- **Internet exchanges** (*Communications*). Candidates: PeeringDB's 52 buildings, checked against the Internet
  Society's list (23 active exchanges in France, January 2027, with their members; it names no building),
  La Fibre's list (2026, overseas too) and the exchanges' own pages. For each:
  which exchanges, how many networks, and the building itself, joined to the data centre already on the map.
  Contacts (e-mail, phones) aren't kept.
- **Ground stations** (*Communications*). Candidates: every place of the radio register with a satellite
  transmitter (49), OpenStreetMap's groups of dishes (10), ARCEP's licences, the operators' own pages
  (Orange, Eutelsat, CNES, the satellite internet companies' gateways). For each: operator, what it's for
  (television, internet, satellite control), number of dishes. Military ones stay with the military
  sites; Météo France's single beacons are left out.

## On the map

- Critical sites gets **Bridges and tunnels** and **Communications**; terminals join Transport hubs. Each
  kind has its tick box, sign and key entry, and is found by the search.
- A bridge or tunnel is a sign at its middle; selected, the structure itself lights up. From zoom 6 those
  with no other way or an hour or more, from 8 half an hour, from 10 the rest.
- Grouped markers, statuses, notes and My layers work as for any site.

## Steps (each committed and pushed)

1. **The measure:** `scripts/road_structures.py` (cut, network, detours; kept between builds like the other
   cuts), its tests on a small made-up network, the faults above fixed. Packages: `scipy` and `osmium`.
   A list of the 50 most important is checked by eye.
2. **The downloads:** traffic counts, SNCF's yards, PeeringDB as three sources of `extra_data.py`,
   refreshed like the others.
3. **The three lookups**, place by place, each with a second check of the doubtful ones.
4. **The SQL:** the new kinds, joined with what's already there.
5. **The map:** signs, key, details, search; STYLE first.
6. **Checks in the app, docs, one rebuild** (with the company cards if approved, and the depots'), export.

It adds about 8 minutes to a full build (measured on the trial). Outside France, the bridges and
exchanges would work too; the terminals, traffic and ground stations are French.

## To decide

1. **Which bridges and tunnels are shown.** Advice: those with a way around of 20 minutes or more (811), the
   lesser ones only when zoomed in. Stricter: 30 minutes (438).
2. **The busy city ones** (Fourvière in Lyon): another street is always near, but can't carry the traffic.
   Advice: shown too, when they carry 50,000 vehicles a day or more.
3. **Whether the card says the extra time** ("If closed: 75 min longer"), or only the traffic and the length.
