# Health sites, fuel stations, and one place for each thing (plan, 2026-12-30)

Asked (spec 7.10, 10.146): add the official French lists of health sites and fuel stations,
**with no duplicate of what the map already shows**; where both know a site, merge their
details. And settle which layer shows what, as some sites are in OpenInfraMap's layers and
others in Critical sites.

## What there is (measured 2026-12-30)

**Fuel stations** (Ministry of the Economy, 3 MB, updated all day): 9,846. OpenStreetMap
keeps their official number, and **9,738 are on the map already**, by that number. So at
most 108 are missing. What the list adds is details: fuels sold, services, opening hours,
card payment day and night, motorway or not.

**Health sites** (FINESS, Ministry of Health, 48 MB, edition of May 2026): 102,939 entries.
Many aren't places to show: home help, administrative bodies, training schools.

| | In the list | On the map by number | No number in common | of which nothing like it nearby |
|---|---|---|---|---|
| Pharmacies | 19,502 | 16,922 | 2,580 | 1,846 |
| Hospitals, clinics, psychiatric centres | 5,407 | 2,268 | 3,139 | 2,615 |
| Medical laboratories | 4,380 | 2,682 | 1,698 | 1,349 |
| Nursing homes | 7,525 | 7,176 | 349 | 222 |
| Health centres and group practices | 6,401 | 662 | 5,739 | 3,802 |
| Dialysis | 629 | 76 | 553 | 524 |
| Blood donation | 206 | 0 | 206 | 128 |

(Mainland France. "Nothing like it": no place of that kind with the same name within 400 m,
none without a number within 100 m, none at all within 60 m.) OpenStreetMap has the
laboratories, nursing homes and health centres too, but the map draws none of them today.

**Distance alone can't tell what's the same.** Tried on the pairs whose number is known,
taking the nearest place of the same kind within 100 m:

| | Right | Wrong | Found nothing |
|---|---|---|---|
| Pharmacies | 14,653 | 411 | 1,858 |
| Nursing homes | 5,146 | 292 | 1,738 |
| Hospitals and clinics | 1,025 | 135 | 1,108 |

The official positions are the reason: a true pair is typically 9 m apart for a pharmacy but
97 m for a hospital, and one hospital in ten is over 500 m off. A hospital also has several
entries, one per activity. So most of the 2,615 "missing" hospitals probably aren't missing.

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
| Fuel and gas storage tanks (755) | Critical sites, Fuel | Oil & Natural Gas, with the depots |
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

## On the map

In *Health and emergency*, each with its own row, sign and search:

- as today, with more details: hospitals, clinics, pharmacies;
- new: **nursing homes**, **medical laboratories**, **health centres**, **dialysis**, **blood
  donation**. OpenStreetMap's and the list's together. From zoom 12 or 14, unticked at first.

**Shelters**, a group of its own in Critical sites, off at first. One sign, a colour per type,
and a tick box per type, so any of them can be shown alone:

| Type | In the list (all of France) | What it holds |
|---|---|---|
| Homeless people, emergency | 2,841 | reinsertion centres (CHRS, 883), other reception centres (1,681), beds with medical care (277) |
| Asylum seekers and refugees | 579 | CADA (415), provisional housing centres (164) |
| Children and teenagers | 3,518 | children's homes (1,888 MECS, 274 foyers, 55 villages, 46 nurseries), small living places (794), parent and child centres (209), placements by the courts (219), unaccompanied minors (33) |
| Women | not a type of the list | those whose name says so ("Solidarité femmes", "femmes victimes de violences"), taken out of the types above; OpenStreetMap's tags |
| Social residences | 3,206 | boarding houses (1,095), young workers' homes (707), migrant workers' homes (127), others (1,277): long stays rather than shelter, so a type apart |

- The card says the official kind in full, who runs it, the phone, and what both sources know.
- Few carry their number in OpenStreetMap (17 of the 883 CHRS, 5 of the 415 CADA, 270 of the
  1,888 MECS), so most are tied by name or are new: more to check by hand than elsewhere.
- **The address may be an office:** many centres house people in flats around a town, and the
  list gives one address. Not told apart in the list, so the card says "address as declared".
- Only what the two sources publish: no address is looked for elsewhere.
- The filter also works in the search ("shelter", "CADA", "foyer").

Left out: services with no place to visit (home help, home nursing, coordination bodies,
schools). Homes for disabled people (about 5,200) are neither health sites nor shelters: not
asked for, easy to add as a type later.

## How it fits the code

- `scripts/extradata/finess.py`, `fuel_stations.py` (new), as the other sources:
  `extra_data.py import fr-finess`, `fr-fuel`; files kept, offline afterwards.
- `schema/fork/site-records.sql` (new): the matching, one table: entry, place, which clue.
  ICPE, FINESS and fuel use the same one. `site-records-checked.sql`: what was settled by hand.
- `schema/fork/sites.sql`: new kinds, the merged details, places in several layers.
- `scripts/osm_object_kinds.py`: the new kinds; `osm_objects.py`: the SIRET kept.
- `web/src/fork/modules/sites/`: rows, signs, card; `ui/`: a layer standing in for another.
  Upstream's files aren't touched.
- `docs/STYLE.md`: *One thing, one place* becomes rules 1 and 3.

## Steps

Tests first, each checked in the real app. The database is rebuilt once per step.

1. **One place per thing, with what's here** (rule 3): tanks, dams, parts, the ICPE dots.
   Nothing to download. First, as the rest relies on it.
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

## Decided (2026-12-30)

- The five new health kinds, unticked at first.
- No fuel prices.
- Tanks go to Oil & Natural Gas, dams to Water.
- Shelters are shown, as a group of their own, filtered by type.
