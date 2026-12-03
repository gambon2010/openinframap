# Mayors and councillors (plan, 2026-12-03)

Asked (spec 10.130): the elected officials of the national register ("maire de
Molsheim"). Not started. The other people sources stay in the backlog (spec 10.129).
Builds on the companies' officers (`archive/company-officers.md`): the same shapes for
a person, a search result and a card.

## What there is (looked at 2026-12-03)

The Ministry of the Interior's **Répertoire national des élus** on data.gouv.fr
(dataset `5c34c4d1634f4173183a64f1`; not INPI's register, though both are called
"RNE": the code calls this one `elected`):

- **Open:** Licence Ouverte 2.0, no account; refreshed quarterly (last 2026-11-20,
  after the March 2026 municipal elections).
- **Files:** one CSV a kind of mandate (`;`-separated, UTF-8, a header row), **81 MB in
  all**:

| File | Size | Rows (about) | Placed by |
|---|---|---|---|
| Municipal councillors (`cm`) | 65.2 MB | 470,000 (from its size) | commune (INSEE code) |
| Community councillors (`epci`) | 10.3 MB | 70,000 | the EPCI's SIREN, and their commune |
| Mayors (`mai`) | 4.3 MB | 35,000 | commune |
| Departmental councillors (`cd`) | 0.5 MB | 4,000 | canton (code and name) |
| Regional councillors (`cr`), Corsica's and overseas assemblies (`ma`) | 0.3 MB | 2,500 | region, collectivity |
| District councillors of Paris, Lyon, Marseille (`ca`) | 0.2 MB | 1,000 | arrondissement |
| Deputies (`dep`), senators (`sen`), MEPs (`rpe`) | 0.1 MB | 1,000 | constituency, département |
| French people abroad's councillors (`consfde`, `afe`) | 0.1 MB | 500 | consular district |

- **Columns** (mayors' file): département, commune's INSEE code and name, last name,
  first name, sex, **full date of birth**, socio-professional category (code and
  label), when the mandate and the office began. The councillors' files add the office
  ("2eme Vice-président du conseil communautaire", "Adjoint au maire") and nationality.
- **A person in several files:** a mayor is in the mayors' file and the councillors';
  several offices are several rows. No identifier: names and date of birth tell them
  apart (as INPI's officers).
- **Known gaps** (data.gouv.fr's discussions): some communes missing from the mayors'
  and the EPCI files at times, the office's label empty for a few communes; corrections
  go through the prefectures, not the site.

## How it fits the code

```
data.gouv.fr ──(netsafe download, as the other French sources)──▶ data/downloads/extra/fr-elected/*.csv
                         │ scripts/extradata/elected.py (csv: one file at a time)
                         ▼
          extra.elected_mandate ──▶ web-backend search/elected.py ("maire de molsheim", "jean martin")
                         └────────▶ a commune's card: its mayor and council (company.py's pattern)
```

| Piece | Follows | What's new |
|---|---|---|
| `scripts/extradata/elected.py` | `inpi_rne.py` / `sirene.py` (a `FrenchSource`, `offer()` with the download's size, one COPY, indexes after loading) | The files read by kind; mandates outside the region's départements left out, as the others |
| `extra.elected_mandate` (`schema/fork/extra.sql`) | `extra.company_officer` | Added to `FEATURE_TABLES`; `extra.officer_words` reused for the names' index (the same immutable wrapper) |
| `web-backend/src/fork/search/elected.py` | `search/officers.py` (name readings, `MAX_MANDATES`) | An office and a place: "maire de molsheim", "maire molsheim", "adjoint molsheim", "conseillers municipaux molsheim"; a name alone ("line evalet") |
| The mandate's place | `search/communes.py`'s commune point | The commune's town hall when OpenStreetMap has it (`osm_object`, `amenity=townhall` in the commune: 37,000 in France), else the commune's point |
| A commune's card | `details/company.ts`'s "People" (fetched when it opens) | `/commune/{code}/council`: the mayor first, the deputies (adjoints), the councillors; the commune's card from the search gets the section |
| An elected person's card | the company card | Their offices, born (the year only, as the officers'), profession's category |

## The table

```sql
CREATE TABLE IF NOT EXISTS extra.elected_mandate (
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    kind text NOT NULL,             -- the file: 'mai', 'cm', 'epci', 'cd', 'dep'...
    office text,                    -- "Maire", "1er adjoint au maire", "Vice-président..."
    commune text,                   -- INSEE code, when the mandate has one
    area_code text,                 -- else what it's for: EPCI's SIREN, canton, constituency...
    area_name text,
    last_name text NOT NULL,
    first_name text NOT NULL,
    sex text,
    born date,                      -- as published (in full); cards show the year
    profession text,                -- the category's label
    mandate_since date,
    office_since date
);
```

Indexes after loading: `(commune)`, `(kind, area_code)`, GIN on the names' words.
About 600,000 rows: **about 150 MB** with the indexes (estimated from the officers'
2.0 GB for 14 million); an export grows by about 50 MB.

## Steps

### 1. The import (half a day)

`extradata/elected.py` and the table, the menu's choice "Elected officials (the
Interior's register)", `import fr-elected`. Tests: a row of each kind of file read
(a mayor, a councillor with an office, an EPCI councillor, a deputy), the rows outside
the region left out, the CSV's columns in the table's order.

### 2. The search (half a day)

`search/elected.py`, kind `elected`, ranked with the communes' results (a mayor is
what's asked when "maire de X" is typed: tier 0, as a commune): an office word (maire,
adjoint, conseiller, député, sénateur...) and a place (a commune's name or INSEE code,
read as `communes.py` reads them), or a person's name (the readings and
`MAX_MANDATES` of `officers.py`). Each placed at the town hall, else the commune.
Tests: the query's readings ("maire de molsheim", "maire molsheim", "jean martin
maire"), a result's shape and rank.

### 3. The cards (half a day)

A commune's card (from the search, a commune or a postcode) gets its council, the
mayor first; a mandate's result opens its person's card: their offices together.
Tests: the lines (a mayor, an adjoint with their office's date, no office), the
council's order.

### Later, on request

- **One person in both registers:** an elected official who also runs companies,
  matched by last name, first first name and month of birth (INPI's only has the
  month): "Also runs: SCI X (gérant)" on their card, and "Maire de Molsheim" on the
  officer's line of a company's card. The match can be wrong for namesakes born the
  same month: shown as "probably the same person". Belongs with spec 10.128's "a
  person's other companies" (`company-search.md`, part 4).
- **Cantons and constituencies on the map:** the departmental councillors and deputies
  are placed only by name without their outlines (OpenStreetMap has cantons as
  `boundary=political`, not imported; IGN's ADMIN EXPRESS has them). Until then they
  are found by name and département only.

## Looked at before writing (reuse)

- The dataset's own page and discussions on data.gouv.fr (files, sizes, gaps).
- The import, search and card reuse the companies' officers' pieces as they are; no
  new package (Python's `csv` reads the files).

## To decide

- **Full dates of birth:** published in full by the ministry; kept in full (they make
  matching with other registers reliable) but shown as the year only, as the
  officers'. Or keep only the month and year, as INPI does: say if you'd rather.
- **Which files:** all twelve (81 MB, every mandate searchable), or only the communes'
  (mayors and municipal councillors: 70 MB, the step that answers "maire de Molsheim").
  The plan takes all twelve: the others add 11 MB.
