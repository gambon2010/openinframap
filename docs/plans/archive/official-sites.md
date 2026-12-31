# Health sites, fuel stations, and one place for each thing (plan, 2026-12-30)

Status: **done** (2026-12-31).

Asked (spec 7.10, 10.146): add the official French lists of health sites and fuel stations,
**with no duplicate of what the map already shows**; where both know a site, merge their
details. And settle which layer shows what, as some sites are in OpenInfraMap's layers and
others in Critical sites.

## What there is (measured 2026-12-30)

**Fuel stations** (Ministry of the Economy, 3 MB, updated all day): 9,846. OpenStreetMap
keeps their official number, and **9,738 are on the map already**, by that number. So at
most 108 are missing. What the list adds is details: fuels sold, services, opening hours,
card payment day and night, motorway or not.

**Health sites and shelters** (FINESS, now published by the Agence du Numérique en Santé):
two files a month, the places (52 MB) and what each does (62 MB). The file first planned on
stopped in May 2026: not used. 101,890 places are open in mainland France, which is what the
map covers; many aren't places to show (home help, administrative bodies, schools).

| | Open, mainland | On the map's data by number |
|---|---|---|
| Pharmacies | 19,367 | 16,837 |
| Nursing homes | 7,535 | 7,159 |
| Health centres and group practices | 6,754 | 660 |
| Hospitals, clinics, psychiatric centres | 5,502 | 2,259 |
| Medical laboratories | 4,426 | 2,671 |
| Dialysis | 650 | 76 |
| Blood donation | 208 | 0 |
| Shelters, all types | 10,246 | 478 |

The others are in OpenStreetMap without their number, or missing: only the matching will
tell. OpenStreetMap has laboratories, nursing homes and health centres too, but the map
draws none of them today. About 1,900 places have no position: found by their address (the
addresses are on disk), or left to check. The files also give the company number (88 % of
places), the closures, **who a place is for, the ages and how many places it has**.

**Distance alone can't tell what's the same.** Tried on the pairs whose number is known,
taking the nearest place of the same kind within 100 m:

| | Right | Wrong | Found nothing |
|---|---|---|---|
| Pharmacies | 14,653 | 411 | 1,858 |
| Nursing homes | 5,146 | 292 | 1,738 |
| Hospitals and clinics | 1,025 | 135 | 1,108 |

The official positions (measured on the May file) are the reason: a true pair is typically 9 m apart for a pharmacy but
97 m for a hospital, and one hospital in ten is over 500 m off. A hospital also has several
entries, one per activity. So most hospitals without a number probably aren't missing.

**The layers.** Between OpenInfraMap's and Critical sites:

- 68 objects are in both, 38 of them dams that are also power plants;
- about 170 silos and 28 storage tanks stand inside a plant or a waterworks drawn already;
- the ICPE register is the largest source of doubles: of its 40,322 dots, 3,938 are under a
  depot's sign and 1,999 within 50 m of a site or facility of a kind it covers (landfills,
  fuel stations, silos, hospitals, power plants, refineries...).

## Rule 1: one real place, one sign

An official entry is a **record about a place**, not a place of its own. Each is tied to a
place of the map, the surest clue first:

1. **the official number**, in OpenStreetMap's tags;
2. **the company number** (SIRET) or the phone number, the same on both sides and not shared
   by several places (the import drops OpenStreetMap's SIRET today: kept from now on);
3. **the same name and kind**, within 400 m;
4. **the only place of its kind without a number**, within 50 m, when no other entry
   claims it.

Then:

- **Entries of one place are one:** same body, same kind, same spot. A hospital's
  psychiatric unit or dialysis centre is a line in the hospital's card.
- **Two places of the map with the same number and kind** are one too (2,613 health numbers
  and 211 fuel numbers are on several objects, often a building and its point): one sign.
- **A new sign only when it's sure:** nothing of its kind near that could be it, and a
  position good to the address. For a hospital: never by itself, each is looked at first.
- **When in doubt, no sign.** The entry goes to a list with its reason, which I go through;
  what's settled is kept in a file, as for the military sites. It can be found by the
  search meanwhile, marked "position to check".

A place the official list no longer has (356 fuel stations, 656 pharmacies with a number)
stays, and its card says "no longer in the official list: may have closed".

## Rule 2: the details, field by field

| | Taken from |
|---|---|
| Position, outline | OpenStreetMap; the list only for a new place |
| Name | OpenStreetMap; the list's when there is none |
| Official kind, number, who runs it, opening date | the official list |
| Who it's for, ages, number of places | the official list |
| Fuels, services | the official list, then OpenStreetMap for what it doesn't say |
| Phone, opening hours, website | whichever has it; if they differ, both, each with its source |

Nothing one source knows is lost because the other has the place too. The sources and their
dates are in the debug details, as everywhere.

## Rule 3: which layer shows what

**Infrastructure** (OpenInfraMap's: Power, Telecoms, Oil & Natural Gas, Water...): networks,
and whatever makes, moves or stores what runs in them. **Critical sites**: places people go
to or depend on. One question decides: *is it part of a network?*

| | Today | After |
|---|---|---|
| Storage tanks known to hold fuel or gas (755) | Critical sites, Fuel | Oil & Natural Gas, with the depots (*What a tank holds*) |
| Dams (1,440) | Critical sites | Water |
| Landfills, weather stations | Critical sites, Water and waste | the same, renamed "Waste and weather" |
| Fuel stations | Critical sites, Fuel | the same: people go there |
| A silo or tank inside a plant or waterworks | drawn on top of it | a line in its card, as a military base's parts |
| ICPE register | dots of its own | a record tied to its place (rule 1); a dot only for sites nothing else shows |

A shop or a hospital with solar panels stays what it is, and the panels theirs (spec 7.7).

**Something that belongs in two layers has one home**, which draws it. The other draws it only
while the home is switched off: a dam that is a power plant is a plant when Power is on, a
dam when only Water is. So switching a layer off never hides something you asked another
layer to show, and nothing is ever drawn twice.

## What a tank holds

Only what a mapper wrote in OpenStreetMap (`content`) says so. The 755 shown are those with
fuel (256), oil (150), gas (335) or a named gas (14). Of all the tanks in France's data,
21,117 don't say, and thousands hold water, slurry, sewage or wine. So:

- **Said:** shown, with the word as it is. "Gas" alone may be propane as well as nitrogen, and
  "oil" may be olive oil: the card says "Gas (which one isn't said)". About 55 tanks written
  otherwise (LNG, LPG, propane, petroleum, capitals) are missed today: added.
- **Not said, inside an oil or gas site (2,230):** a line in that site's card, as its other parts.
- **Not said, on a classified site (7,158 within 150 m of one, many of them farms):** nothing is
  guessed. The tank's card gives the site's name and what it is authorised to store, as such.
- **Not said, elsewhere:** a row of its own, "Tank, contents not given", off at first and only
  from zoom 14.

## On the map

In *Health and emergency*, each with its own row, sign and search:

- as today, with more details: hospitals, clinics, pharmacies;
- new: **nursing homes**, **medical laboratories**, **health centres**, **dialysis**, **blood
  donation**. OpenStreetMap's and the list's together. From zoom 12 or 14, unticked at first.

**Shelters**, a group of its own in Critical sites, off at first. One sign, a colour per type,
and a tick box per type, so any of them can be shown alone:

| Type | Open, mainland | What it holds |
|---|---|---|
| Children and teenagers | 3,547 | children's homes, nurseries, small living places, parent and child centres, placements by the courts, unaccompanied minors |
| Social residences | 3,250 | boarding houses, homes for young workers and for migrant workers: long stays rather than shelter, so a type apart |
| Homeless people, emergency | 2,821 | reinsertion centres (CHRS), emergency and other reception centres, beds with medical care |
| Women | 726 of the above and below | said by the official file: victims of violence, women alone, isolated mothers |
| Asylum seekers and refugees | 628 | CADA, provisional housing centres |

A place can be for several: it's one sign, shown when any of its types is ticked.

- The card says the official kind in full, who it's for, the ages, the number of places (given
  for 97 %), who runs it, the phone, and what both sources know.
- Only 478 carry their number in OpenStreetMap, so most are tied by company number or name, or
  are new: more to check by hand than elsewhere.
- **The address may be an office:** many centres house people in flats around a town, and the
  list gives one address. Not told apart in the list, so the card says "address as declared".
- Only what the two sources publish: no address is looked for elsewhere.
- The filter also works in the search ("shelter", "CADA", "foyer").

Left out: services with no place to visit (home help, home nursing, coordination bodies,
schools). Homes for disabled people (5,151) are neither health sites nor shelters: not
asked for, easy to add as a type later.

## What else it touches

- **Notes, statuses and copies** already put on a site stay on it when it moves to another
  layer or is merged with its double: they're found by the object and its place. Tested.
- **Rows unticked** in the key for tanks and dams stay so: a row is remembered by its icon,
  which doesn't change. The Data layers entries aren't carried over (no compatibility layer).
- **The search:** a pharmacy, its company and its point of interest are one result, tied by the
  company number, and a site's card opens its company. Today they're found separately.
- **The counts** in the grouped discs, the printed legend and the search words ("barrage",
  "citerne") follow the moves.
- **Only France:** elsewhere the map keeps what OpenStreetMap has.
- **Updates:** importing again takes the new month; what was checked by hand is kept by
  official number, and what changed since is listed again.
- **The drive and the export** take the new files along (about 120 MB).
- **The depots' plan** uses the same tables and waits for its documents (Géorisques answers
  slowly): this one goes first, and both share one rebuild.

## How it fits the code

- `scripts/extradata/finess.py`, `fuel_stations.py` (new), as the other sources:
  `extra_data.py import fr-finess`, `fr-fuel`; files kept, offline afterwards. The new files
  hold codes only: their words, from the Ministry's older files, in a table of the repository.
- `schema/fork/official-ties.sql`, `official-sites.sql`: FINESS and fuel, which place each entry
  is about and what the map draws of it. `official-checked.sql`: what was settled by hand.
- `schema/fork/site-records.sql`: the same for the register of classified installations.
- `schema/fork/sites.sql`: new kinds, the merged details, places in several layers.
- `scripts/osm_object_kinds.py`: the new kinds; `osm_objects.py`: the SIRET kept.
- `web/src/fork/modules/sites/`: rows, signs, card; `ui/`: a layer standing in for another.
  Upstream's files aren't touched.
- `docs/STYLE.md`: *One thing, one place* becomes rules 1 and 3.

## Steps

Tests first, each checked in the real app. The database is rebuilt once per step.

1. **One place per thing, with what's here** (rule 3): tanks and what they hold, dams, parts,
   the ICPE dots.
   Nothing to download. First, as the rest relies on it. **Written 2026-12-31** (below).
2. **Fuel stations:** the matching on the easy case, about 100 new at most.
3. **Health, what the map shows already:** pharmacies, hospitals, clinics.
4. **Health, the new kinds.**
5. **Shelters**, with their types.
6. **The doubtful ones**, by hand, hospitals first.

What must hold, tested on the whole database after every build:

- no official number on two signs, and no OpenStreetMap object drawn by two layers at once;
- no two signs of one kind and one name within 100 m, but for those checked;
- every entry of a kind shown is either tied to a place, new, or on the list to check: the
  three add up to the official total;
- the matching without the numbers, tried on the pairs whose number is known: under 1 %
  wrong, or that clue isn't used for that kind.

And 100 of each kind drawn at random, looked at one by one, the count written here.

## Step 1, as tried on France (2026-12-31)

- **Tanks:** 774 said to hold fuel or gas are shown, 17,940 that don't say are in the row off
  at first; 10,580 said to hold something else (water, slurry, wine...) aren't shown. 5,377
  tanks and 203 silos stand inside a plant, or are mapped as one: lines in its card.
- **The register's entries tied to a place:** 3,845 to a depot by their number, 532 to other
  places. Fewer than the 1,999 counted by distance alone: most of those were neighbours. So a
  place takes an entry only when the entry's trade and activities say it can be one
  (`icpe_place_rule`), and landfills, plants and refineries only from inside their outline (a
  scrapyard beside a landfill, a sorting centre beside a wastewater plant). About 60 pairs
  read one by one after these rules: all right. An airport, port, town hall or university is
  never the entry: a company there is.
- **An entry's dot** hides only while the layer that draws its place is on, and from the zoom
  it's drawn at.

## Steps 2 to 6, as tried on France (2026-12-31)

- **Imported:** `extra_data.py import fr-finess fr-fuel` (55,076 places, 9,846 stations) into
  `extra.official_place`.
- **Matching:** `schema/fork/official-ties.sql`; the clues' order and reach are written there. A
  number far from its entry's address, with an unnumbered match at that address, is mostly a
  place that moved: the match at the address wins.
- **Where every entry went** (the three add up to the list, checked):

| | Entries | On a place of the map | New | In doubt | Not a place |
|---|---|---|---|---|---|
| Pharmacies | 19,342 | 17,598 | 983 | 761 | |
| Shelters | 10,526 | 944 | 6,802 | 2,779 | 1 |
| Fuel stations | 9,846 | 9,816 | 16 | 14 | |
| Nursing homes | 7,533 | 7,350 | 91 | 92 | |
| Health centres | 6,727 | 1,195 | 3,655 | 1,877 | |
| Hospitals and their units | 5,645 | 3,728 | 1,106 | 760 | 51 |
| Laboratories | 4,448 | 3,190 | 555 | 703 | |
| Dialysis | 647 | 106 | 318 | 223 | |
| Blood donation | 208 | 40 | 55 | 113 | |

- **How right the matching is**, tried with the numbers hidden: under 1 % wrong for the company
  number and the phone. Entries that would have been given a second sign: fuel 2.8 %, pharmacies
  1.3 %, nursing homes 1.8 %, laboratories 0.8 %, health centres 2.4 %, hospitals 3.7 %, dialysis
  4.3 %, shelters 6.4 %.
- **A hospital's day units and consultations in town** are shown as clinics, not hospitals. A
  unit inside another place of care is a line in that place's card.
- **By hand** (`schema/fork/official-checked.sql`): the hospitals whose position is good, judged
  from their name, body, address and neighbours (not visited or looked up one by one), and the
  fuel stations. What that doesn't settle stays in doubt, as do the places without a good
  position: the search finds them.
- **At random:** 100 new places of each kind (all of them when fewer), compared with what the map
  has within 600 m. Perhaps already there under another name: laboratories 2, health centres 2,
  hospitals 1, nursing homes 1, pharmacies 1, shelters 0, dialysis 0, fuel 0. Blood donation
  failed (13 of 68): its names say nothing, so any unclaimed place within 600 m is now a doubt.
- **Same name within 100 m:** four pairs left, looked at: three are residences in several
  buildings or of two bodies; the fourth, a pharmacy, is twice in OpenStreetMap.

## Decided (2026-12-30)

- The five new health kinds, unticked at first.
- No fuel prices.
- Tanks go to Oil & Natural Gas, dams to Water.
- Shelters are shown, as a group of their own, filtered by type.
