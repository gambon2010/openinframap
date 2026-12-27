# Companies and people: filter them, see them all on the map (plan, 2026-12-27)

Asked (spec 10.128, 10.131, 10.132): filter France's companies and the people running
them, then show everything found on the map. **Done 2026-12-27.** The data was imported already:
INSEE's companies (`company-officers.md` and `extradata/sirene.py`), the people
running them, and the elected officials (`elected-officials.md`).

Replaces the plan of 2026-12-03 (companies only): the two share their filters, their
list and their map, so they're one panel.

## What it does

One panel, **Companies and people**, opened by a button of the map's (top right). At its
top, what to list: **Companies** | **People**. Under it the filters, the same for both:

- *Companies* with a filter on people: "restaurants in Alsace run by someone born before
  1960".
- *People* with a filter on companies: "the people running those restaurants".

Switching keeps the filters, so one goes from companies to the people behind them and
back.

### Filters

Each is a row; an empty one isn't used. A search needs one at least.

| About the company | |
|---|---|
| Name | words of its name or its company's |
| Activity | picked by its words, at any level: a sector ("Industrie manufacturière"), a branch, one code (56.10A); several at once |
| Where | a commune, a postcode or a département, several at once; in view; within a distance of a place; inside an area of My layers |
| State | open (at first), closed, both |
| Opened, closed | between two dates |
| Employees | from, to (INSEE's bands; known for 2.2 of 37 million establishments, said beside it) |
| Legal form, category | sole trader, SARL, SAS, association...; small, mid-size, large |
| Establishments | all (at first), or head offices only |

| About the person | |
|---|---|
| Name | last name, first names, or both |
| Born | between two months ("1950 to 1959") |
| Lives in | a commune, a postcode or a département |
| Role | manager, president, director... |
| Runs at least | N companies |
| Elected office | mayor, councillor, deputy...; political label where known |

Under the filters, the count, as soon as it's known: "6,311 companies", "6,809 people".

### When it's vague

Nothing is refused for being common: "martin" is 51,694 people, and they're all on the
map. Over 1,000 found, the panel says what would narrow it: the count, the filters not
used yet that would help, and the départements with the most, each a click away
("Nord 2,914"). Only a search the database can't finish in 15 seconds is stopped, saying
what to add.

### On the map

- **Everything found is drawn**, however many: zoomed out, circles with their count, a
  circle standing for what's under it, larger with the count; closer, a dot each. A
  click on a circle zooms in, on a dot opens the card.
- **Several at one address** (471 companies share one in Strasbourg): one dot with its
  count; a click lists them.
- **Not sure where:** INSEE places 2 million establishments only roughly (code 33: half
  of them over 7.7 km off). Theirs is a hollow dot, their card says "place approximate",
  and a tick box leaves them out.
- **People** are drawn at the companies they run, or, with a switch, where they live.
  For homes only the commune is known, not the address: a circle per commune, at its town
  hall, never a dot that looks like a house. About 275,000 people have neither a commune
  nor a postcode: counted in the list, "12 not on the map". Elected officials are at their
  town hall.
- The results stay when the panel is closed (a chip under the search box says what's
  shown, × removes it), and print with the map, with a line in its legend.

### The list

Beside the map: 50 a page, sorted by distance from the map's centre, date or size. "In
view" keeps to what the map shows, as it moves. A line opens the card and highlights the
place. A CSV file of it all; up to 2,000 copied into a layer of My layers.

## Where people work and live: what there is

| | Where they work | Where they live |
|---|---|---|
| Who runs a company (9.8 million in the database) | the company's head office, with its address: 9.79 million have one on the map, 7.35 million an open one | the commune only: 93 % with its code, 97 % its postcode. INPI's file leaves the street out |
| Sole traders (**not among the people yet**) | their business's address: 96 % with the street, 77 % with the number | the commune, for a third of them |
| Elected officials (0.58 million) | their town hall, or the seat of what they're elected to | not published |

- "Work" is the company's address, which isn't always where the person is: a head office
  can be an accountant's or a lent address, and a manager can run a company from afar.
- **Sole traders** (craftspeople, doctors, farmers, micro-businesses: 7.9 million of the
  17 million open establishments) are found as companies, by their name, but the people
  import left them out as SIRENE names them. A search for people born in the 1950s would
  miss them all. INPI's file, already downloaded, has their name, for a third the month
  of birth and home commune (12 files of the 5,470 looked at). Step 4 adds them. Those
  who asked INSEE not to publish their name (2.5 million open establishments) stay out,
  as they are of the companies.
- A sole trader's business address is often their home: nothing in the data says which,
  so the app shows it as the business's.

## How it works

**One search, kept in the backend's memory.** The filters become one SQL query that reads
only numbers: which company or person, where, when, what size. They're kept as NumPy
arrays, and everything else comes from them: the count, the map's tiles at every zoom, the
list's pages. Moving the map asks the database nothing; only a page of the list reads the
names of its 50 lines.

Tried on the real data (2026-12-27, the tables already in the computer's memory; the
first search after a start is slower, to be measured):

| Search | Found | Database | Then, a map tile |
|---|---|---|---|
| Open restaurants, France | 127,539 | 0.9 s | 2 to 32 ms |
| Everything open, postcodes 67 | 228,670 | 0.7 s | 2 to 28 ms |
| **Everything open in France** (the largest) | 14,069,775 | 4.8 s, and 2.9 s to sort by place | 74 to 368 ms |
| Open companies in 67 run by someone born before 1960 | 22,444 | 5.0 s | |
| The same for restaurants, France | 6,311 | 4.9 s | |
| The same for all open companies | 1,158,375 | 10.7 s | |

What that settles:

- **No new indexes at first:** reading the whole company table takes about 2 seconds. The
  earlier plan's indexes on activity and commune come only if real use shows the need.
- **Companies first, then their people** when both are filtered: asking for each company
  whether someone fits, or starting from the people, took from 7 seconds to over 3
  minutes. PostgreSQL's parallel hash is switched off for these: it ran out of the
  container's shared memory (128 MB) and failed.
- **Memory:** 16 bytes a result; the largest search took 225 MB. The latest searches are
  kept up to 500 MB together, the oldest dropped first.

**A search is its filters.** They're written in one fixed order as the address's
parameters; the same filters are the same search, for every user. One dropped from memory
(or a backend restarted) is simply run again. Nothing to store, nothing to expire.

| Route | Answers |
|---|---|
| `GET /directory/found?<filters>` | the count, its départements, how many can't be placed, the bounds |
| `GET /directory/tiles/{z}/{x}/{y}?<filters>` | a vector tile: circles with counts, or the results |
| `GET /directory/page?<filters>&sort=&page=&bounds=` | 50 lines |
| `GET /directory/file?<filters>` | the CSV file |
| `GET /directory/choices` | activities by level, legal forms, roles, offices |

### In the code

| Piece | What |
|---|---|
| `web-backend/src/fork/directory/` | `filters.py` (the parameters read and checked: known ones only), `query.py` (filters to SQL: fixed pieces, values always bound), `found.py` (the arrays, those kept), `tiles.py`, `pages.py`, `choices.py`, `routes.py` |
| `web/src/fork/modules/directory/` | `panel.tsx`, `filters/` (a row per filter), `list.tsx`, `layers.ts`, `state.ts` (the filters as parameters and back) |
| `web/src/fork/services/directory.ts` | "Open the panel with these filters": what the cards call, as modules never import each other |
| `ui/key`, `services/legend.ts`, `ui/chip.tsx`, `details/company.tsx`, `details/elected.tsx` | reused: the legend, the chips, the cards |
| Removed | `/search/people` with `search/people.py` and `search/officers.py`: nothing in the app asks them, and this replaces them. What the cards and the search box use of theirs and of `search/elected.py` stays |

Nothing hand-made where a package does it: tiles by `mapbox-vector-tile`, arrays by NumPy
(both there already), circles and dots by MapLibre. MapLibre's own clustering was looked
at: it needs every point in the browser (14 million).

## Steps

Each is finished, checked in the real app and committed before the next.

1. **The data.** New columns from the files already downloaded (nothing to download):
   commune code, legal form, category, how sure the place is; the activities' levels; the
   legal forms' names (INSEE's list, to be found as a file). The companies are then
   imported again, and exported.
2. **Companies on the map.** The filters about companies, the count, the circles and dots,
   the hollow ones, several at one address, the card. The first one of use.
3. **The list.** Pages, sorting, in view, the CSV file, copying to My layers.
4. **People.** The sole traders imported among them (INPI's file read again, already
   downloaded; the size measured first). The filters about people, the Companies | People switch, people at their
   companies or their homes; a person's card with all their companies; from a company's
   card, "Other companies" on each person's line.
5. **Elected officials** among the people, with their offices and labels.
6. **When it's vague:** what would narrow it, the départements with the most; the old
   people search removed.

Later, if wanted (from the first plan): companies linked by a shared person, drawn as
lines between them; groups (a company's parents and subsidiaries); addresses where many
companies are only registered.

### Tests

- Filters: each one set, empty, at its edges; unknown ones refused; parameters to filters
  and back the same.
- SQL: on a throwaway database (as `test_landmarks_sql.py`): a few companies and people,
  every filter, both filtered together, someone running two companies counted once.
- Tiles: every result in exactly one circle or dot at each zoom, the counts adding up to
  the total; nothing lost at a tile's edge.
- The memory's limit: the oldest search dropped, then found again the same.
- The panel: a filter changed while an older answer is on its way (the older is ignored).

## Watch out for

- **Same name, two people:** one person is every field the same (spec 10.133), so someone
  who moved house can be there twice, each with part of their companies.
- **Officials and company heads stay two entries:** the elected register gives the day of
  birth, the companies' the month: joining them would be a guess.
- **Birth dates that can't be** (year 0000, 9998): 261 people; never in a birth filter,
  still found by name.
- **The first names alone** ("jean": 768,443 people) took 5.7 s: fine, but it's why the
  panel waits for a pause in typing before it asks.

## Decided (2026-12-27)

- Companies: every establishment at first, a filter for head offices only.
- Elected officials are in the same panel.

- People at first where they work, with a switch to their home town.

## As built, where it differs

- **Memory:** 24 bytes a result, about 340 MB for everything open in France; the latest
  searches are kept up to 600 MB. The time limit is 30 seconds, not 15: everything in
  France takes 17 to 20.
- **"In view"** is a tick box of the list, not a filter: the search doesn't start again as
  the map moves. "Inside an area" is asked from the area's right-click menu in My layers.
- **Companies and people together** take 2 to 6 seconds, 14 at most (restaurants and shops
  of all France with who runs them), once the database container had 2 GB of shared
  memory and the joins were shared between six processes. Before, 6 to 28.
- **Sole traders:** 12.6 million of the 16 million; people and mandates went from 2.9 to
  6.5 GB. Their month of birth and home are known for about a third.
- **Deputies, senators and departmental councillors** have no town hall: they're in the
  middle of their département, as a rough place. Those of a region, of the metropolis of
  Lyon or of the French abroad are only counted.
- **An official** is kept to an area by their town hall. Asked anything only a company or
  its manager has (an activity, a role, a home), officials are left out.
- **A person's name** is searched in whole words.
- **Packages:** `downshift` for the fields that offer choices.
- **Not made:** `services/directory.ts`: what one module asks of another is
  `services/requests.ts`.
