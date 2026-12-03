# Searching companies and their officers (plan, 2026-12-03)

Asked (spec 10.128): more complex searches for companies and the people who run them.
Not started. The officers' data comes from `archive/company-officers.md` (10.127): parts 1 to 3
below work without it, part 4 needs it.

## What a search can ask

**Companies (SIRENE, already imported), any of these together:**

- **Name:** words of its name or its company's ("boulangerie", "transports martin").
- **What it does:** a NAF activity at any level: a section ("Industrie
  manufacturière"), a division ("Fabrication de produits métalliques"), down to one
  code ("25.62B"); several at once. Picked from a list searched by its words.
- **Legal form:** sole trader, SARL, SAS, SA, association, public body... (INSEE's
  categories, grouped).
- **Size:** the establishment's workforce band (from... to...), the company's category
  (SME, mid-size, large).
- **State and dates:** open, closed or both; opened between two years, closed between
  two years.
- **Which establishments:** all, head offices only, secondary sites only (the real
  places of business: a head office is often a lent address).
- **Where:** in view; a commune or a département; within a distance of a point (the
  map's centre, a place searched); inside an area drawn in My layers.
- **Registered at a domiciliation address** (optional, part 3b): include, leave out,
  or only those (a head office sharing its address with 20 or more companies).

**People (needs 10.127):**

- **Officers:** companies whose officers match a name, a role (gérant, président...),
  a birth year range ("gérant born before 1960"), or a company-officer (subsidiaries of
  a group).
- **A person's companies:** every company one person runs (the same last name, first
  name and month and year of birth), from their line on a card or by name.
- **Linked companies:** the companies sharing an officer with this one, one or two
  steps away, drawn on the map as lines between their head offices.
- **Holding chains:** a company's parents and subsidiaries through company-officers,
  up and down, a few levels.
- **Busy people:** people running at least N companies in the area searched (a
  pattern of nominee managers and domiciliation).

## How it looks

Not in the search box: it stays one line for finding one thing (typing filters there,
"naf:25.62B dep:67", would be a second way to search and hard to discover).

- **A "Companies" panel** (`makePanel`, `docs/STYLE.md`'s panel look; its entry in
  STYLE.md first): the filters above as a form, one row each, empty rows not used; a
  count as the form changes ("1,284 establishments", "212,407 establishments");
  Search.
- **The results:** a list (name, activity, town, state), sorted by distance, name,
  opening date or size, 50 a page; each opens the company's card (`details/company.ts`)
  and highlights it. On the map at the same time, every result, grouped by the
  backend for what's in view (`GET /companies/map?bounds=&zoom=`, the same filters):
  - zoomed out (below zoom 8): a circle per département with its count;
  - zoomed in (8 to 12): a circle per commune with its count, at the commune's middle;
  - closer, or 2,000 results or fewer in view: the points themselves.
  A circle's size follows its count; a click zooms to it. Only the groups in view are
  sent, so there's no cap on the results (MapLibre's own clustering would need every
  point sent to the browser first).
- **From a card:** "Other companies of this person" on an officer's line, "Linked
  companies" and "Group" on the company: each opens the panel with that search.
- **Keep the results:** a CSV file, or a GeoJSON file My layers imports
  (`userlayers/io/`).
- **Opened from:** the search box's menu ("Search companies…") and the cards. Modules
  don't import each other: the cards ask through a small service
  (`fork/services/company-search.ts`: "open with this search").

## How it fits the code

| Piece | Follows | What's new |
|---|---|---|
| `web/src/fork/modules/companies/` (`panel.ts`, `filters.ts` the form's state as a query and back, `results.ts`, `layer.ts`, `network.ts`) | the other modules, in `MODULES` | The module; its strings in `locales/en.json` (`npm run fork-strings`) |
| `fork/services/company-search.ts` | `services/` (one service several modules use) | "Open the panel with this search" |
| `POST /companies/search`, `GET /companies/count` (`web-backend/src/fork/companies/`) | `search/companies.py` (its SQL, `plan_cache_mode`, `table_exists`) | A filter object read and checked (known fields only, values bounded), turned into SQL from fixed pieces with bound values, never text pasted into SQL |
| `GET /companies/{siren}/linked`, `/group`, `/person` (part 4) | the same folder | Recursive queries, each with a depth and a fan-out cap |
| New columns of `extra.company` | `sirene.py`'s DuckDB query | Its commune's code, its company's legal form and category, the companies at its address (3b) |
| `extra.activity`'s levels | the same Parquet file already downloaded (`activities.parquet`: levels 1 to 5 with labels) | Section, division, group, class codes and labels per row |
| `extra.legal_form` | `extra.activity` (codes and labels) | INSEE's legal categories (three levels), from INSEE's published list |
| The extra schema's restore | `test_extra_schema.py` | Any new function used by an index lives in `extra` |

### The query

One `WHERE` built from the filters that are set, each a fixed fragment:

```
name       → extra.company_name_words(...) @@ to_tsquery(:words)       (GIN, existing)
activity   → c.activity LIKE ANY(:activity_prefixes)  ("25.62B", "25.%", sections as their divisions)
legal_form → c.legal_form = ANY(:forms)
workforce  → c.workforce BETWEEN :from AND :to       (INSEE's bands sort as text)
state      → c.closed IS NULL / IS NOT NULL; opened, closed BETWEEN
area       → c.commune = ANY(:communes) / LIKE :departement || '%'
             / point(c.lon, c.lat) <@ :box AND ST_Contains(:area, ...)
             / point(c.lon, c.lat) <-> :near < :radius
officers   → EXISTS (SELECT 1 FROM extra.company_officer o WHERE o.siren = c.siret / 100000 AND ...)
```

- **Speed:** 37 million establishments. Indexes on the filters that cut most: activity,
  commune (btree), the position (GiST, existing), the name's words (GIN, existing);
  PostgreSQL combines them (bitmap AND). The others (legal form, workforce, dates)
  filter what those give. A search that would read too much stops at a time limit
  (`SET LOCAL statement_timeout`, 15 s) and the panel says "too broad: add a place or
  an activity". The count is the départements' counts added up (the map's first
  grouping), so it's exact and costs one query.
- **Officers' graph:** recursive SQL (`WITH RECURSIVE`), two steps for linked
  companies, five levels for a group; a person or company with more than 200 mandates
  (accountants, administrators of many companies) is shown but not followed, else one
  step reaches half of France.

## Steps

### 1. The data (half a day, then the companies' import again)

- `sirene.py`: the establishment's commune code (`codeCommuneEtablissement`), its
  company's legal form (`categorieJuridiqueUniteLegale`) and category
  (`categorieEntreprise`) on each row: a few bytes each, cheaper than joining 29
  million companies at every search.
- `extra.activity`'s levels from `activities.parquet` (already downloaded).
- `extra.legal_form`: INSEE's list of legal categories (to be found as a file; a few
  hundred rows).
- Indexes on `activity` and `commune`; sizes measured, `offer()`'s estimate updated.
- Tests: `test_sirene.py`'s columns, the levels read from a sample.

### 2. The search (a day)

- `companies/filters.py`: a filter object to SQL fragments and values (each filter
  tested: set, empty, its edges, an unknown field refused); `companies/routes.py`:
  search, count, the time limit.
- Backend tests on the fragments; one against the database for the query's shape
  (`EXPLAIN` uses the indexes for an activity and a département).

### 3. The panel (a day and a half)

- The form, the count, the list, the map layer (STYLE.md: its look written first),
  the card's link, CSV and GeoJSON files.
- Frontend tests: the form's state to a query and back, the list's pages, the
  layer's points.
- Checked in the real app (the debug login): a search per filter, France-wide.

### 3b. Domiciliation addresses (half a day, optional)

- At import: the number of companies whose head office shares this one's address
  (DuckDB, the same address and postcode); "registered at a domiciliation address
  (30,244 companies here)" on the card; the filter above. Measured earlier: 541,806
  companies share an address with 100 or more others, 906,695 more with 20 to 99.

### 4. The officers (a day, after 10.127)

- The officer filters; a person's companies; linked companies (lines on the map
  between head offices, a colour per role); groups; busy people.
- Tests: each recursive query on a small graph (a cycle, a fan-out past the cap, a
  foreign company-officer with no SIREN).

## Size

| What | In the database | In an export |
|---|---|---|
| New columns (commune, legal form, category, address count) | about 0.6 GB | about 0.2 GB |
| Indexes on activity and commune | about 1.5 GB (to be measured) | none (made again on import) |
| Labels (activities' levels, legal forms) | under 1 MB | under 1 MB |
| Officers' indexes for the graph | in `archive/company-officers.md`'s 2 GB | |

## Looked at before writing (reuse)

- The Annuaire des entreprises (the State's company directory, open source) has the
  same filters (activity, legal form, workforce, area, officer's name and birth year)
  over the same files: its filter list and the codes' groupings are the model here.
- The map's groups: MapLibre's GeoJSON clustering was looked at, but it needs every
  point in the browser (millions for "every SAS in France"); grouping by département
  and commune in SQL (`GROUP BY`, the commune code already on each row) sends only
  what's in view, and the groups mean something ("142 in Molsheim"). PostgreSQL's
  recursive queries for the graph: nothing to write ourselves.

## To decide

- The grouping's zooms (départements below 8, communes 8 to 12) and the points'
  threshold (2,000 in view).
- Part 3b (domiciliation) now or later.
