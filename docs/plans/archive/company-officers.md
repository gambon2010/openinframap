# The people behind companies (plan, 2026-12-03, done)

Asked (spec 10.127): add the public, open information about the people tied to a
company (presidents, managers, directors...), with an estimate of the space it takes,
and how it fits the code. Done (2026-12-03): the register imported, a company's card
lists its people, the search box finds a person. The searches that use it further (a
person's other companies, holding chains, filters) are planned apart:
`../companies-and-people.md` (10.128).
Other people sources and the leak databases are in the backlog, not here.

## What there is (measured 2026-12-03)

The companies' data already imported (SIRENE, `extradata/sirene.py`) names no one but
sole traders (their business is in their own name: 14.0 million; 3.2 million more hid
theirs). Who runs a company is in INPI's national business register (RNE):

- **What:** each company's officers: a person's last name, first names, role
  (président, gérant, directeur général, administrateur, commissaire aux comptes...),
  month and year of birth (never the day: the rules forbid it), since when; or a
  company as officer of another (its SIREN, its name).
- **Open:** yes, free, Licence Ouverte.
- **Access:** the owner's data.inpi.fr account, "Accès au serveur SFTP – Entreprises"
  (granted at once). Despite the name it is **plain FTP** on `www.inpi.net` (port 21;
  encrypted FTPS refused), one shared read-only login, kept in
  `data/local/inpi-login.txt`. Ranges and resuming work.
- **What's on it:** two files and a readme, no daily files:
  - `stock_RNE_formalites_NIVEAU1_20260304_1400.zip`: **15.1 GB**, one zip of 5,470
    JSON files (`stock_000001.json`...), 177 GB uncompressed, each a list of 5,000
    companies sorted by SIREN (20 to 38 MB each): about 27 million companies, **ceased
    ones included** (43 % of the sample). INPI's "formalités" format, v4.0.
  - `stock_RNE_comptes_annuels_NIVEAU1_20260320_1400.zip`: 4.3 GB, the annual accounts
    since 2017 (balance sheets, income statements): downloaded with the officers' stock
    and kept for later (the owner's wish), not imported.
  - Daily changes are only in INPI's API (a separate access); the stock is published
    again from time to time (this one dated March 2026, the file replaced in October).
- **Where the officers are:** `formality.content.personneMorale.composition.pouvoirs[]`
  (companies only: sole traders, 62 % of records, are `personnePhysique`, already
  named by SIRENE). Each power: `roleEntreprise` (a code), `typeDePersonne`
  (`INDIVIDU` or `ENTREPRISE`); a person's `individu.descriptionPersonne`: `nom`,
  `prenoms` (a list), `dateDeNaissance` ("1986-09", always month and year); a
  company's `entreprise`: `siren`, `denomination`. Only current mandates (`actif` true,
  or absent for company-officers; none false in the sample).
- **How many** (12 files spread over the stock, 70,029 companies): 0.49 mandates per
  company, so **about 13.4 million** mandates, 87 % people, 13 % companies.
- **Roles seen most** (INPI's codes; labels from its documentation's table): 30 (8,178),
  73 (5,525), 75, 29, 99, 40, 53, 65, 71, 72...
- **Each person's home town:** `adresseDomicile`'s commune, postcode and INSEE code
  (never the street). Kept: the owner wants to show it on the map later (placed at
  the commune, `extra.commune`).
- **Not there:** beneficial owners (closed to the public since the EU court's ruling of
  November 2022).

**Why the month and year of birth are kept:** the RNE gives a person no identifier.
"Jean MARTIN, born 1964-03" is how two mandates are known to be one person's (the
other companies they run, `companies-and-people.md`); without it every Jean Martin of France
is one person.

## How it fits the code

```
INPI FTP ──(lib/net.sh download, curl, resumed)──▶ data/downloads/extra/fr-inpi-rne/stock_RNE_formalites_*.zip
                                       │ scripts/extradata/inpi_rne.py (zipfile: one JSON file at a time)
                                       ▼
                     officers.csv ──COPY──▶ extra.company_officer   (+ extra.officer_role)
                                                     │
            web-backend search/officers.py ◀─────────┤  (a person's name in the search box)
            web-backend company.py /company/{siren}/officers ◀── details/company.ts (the card)
```

Each piece follows one already there:

| Piece | Follows | What's new |
|---|---|---|
| `scripts/extradata/inpi_rne.py` | `sirene.py` (a `FrenchSource`, its `CHOICES`, `offer()` with the download's size, a CSV loaded by one COPY, indexes made after loading) | A login (`data/local/inpi-login.txt`, gitignored, like the debug login), given to curl as a netrc file (never in the command line); the newest stock's name read from the FTP listing |
| The FTP download | `lib/net.sh`'s download (curl: FTP, resuming and exit codes 75/76 as for HTTPS) | A netrc option; nothing else |
| `extra.company_officer` (in `schema/fork/extra.sql`) | `extra.company` (`source` referencing `extra.source`, so a rebuild keeps it) | Added to `FEATURE_TABLES` (`extradata/base.py`; `test_extra_schema.py` fails until it is) |
| `extra.officer_role` | `extra.activity` (codes and labels for the cards) | INPI's role codes and labels, from its documentation's table |
| Officers' word functions | `extra.company_words` / `company_name_words` (immutable wrappers, in `extra`, so the restore works: `test_extra_schema.py`) | `extra.officer_words(last_name, first_names)` |
| `web-backend/src/fork/search/officers.py` | `companies.py` (full-text, `plan_cache_mode`, last word a prefix) | Registered in `search/__init__.py`'s `everything_found`; a result kind `officer`, tier 3 in `ranking.py` (with the open companies) |
| `GET /company/{siren}/officers` | `indoor/`'s `/indoor/building/{id}` (a card fetching its details when opened) | A small route file, `web-backend/src/fork/company.py`, in `routes` |
| The card's officers | `modules/details/company.ts` (`detailsCard` rows) | A section "People" filled when the fetch answers; a company-officer clickable to its own card |
| Export / import | Already: the extra schema goes into the `.oimdb` whole | Nothing to do; the export grows (sizes below) |
| The extra data menu | Its choices (`scripts/extra_data.py`) | One more choice, "Company officers (INPI's RNE, an account needed)" |

## The table

```sql
-- schema/fork/extra.sql
CREATE TABLE IF NOT EXISTS extra.company_officer (
    siren integer NOT NULL,          -- the company run (9 digits fit an integer)
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    role text NOT NULL,              -- INPI's role code (extra.officer_role)
    since date,
    -- A person...
    last_name text,                  -- as registered, upper case ("MARTIN")
    first_names text,                -- "Jean Paul"
    born text,                       -- "1964-03": month and year only
    home_commune text,               -- where they live: its INSEE code ("67300")...
    home_postcode text,              -- ...postcode and name as registered (never the street)
    home_town text,
    -- ...or a company
    officer_siren integer,
    officer_name text,
    CHECK ((last_name IS NULL) <> (officer_siren IS NULL AND officer_name IS NULL))
);
```

- Current mandates only (all the stock has); ceased companies' kept too (their cards
  show who ran them; the search puts them after, as closed companies).
- A company officer with no SIREN (a foreign company) keeps its name alone.
- How much the zip holds that isn't kept (measured on the sample): sole traders' files
  (45 %: SIRENE has them), the companies' establishments, addresses, identity and
  history (35 %: SIRENE has those too), and presence flags (`"voiePresent": true` on
  every field: 36 % of all the text). The officers are 12 % of the JSON, and the fields
  kept 0.45 % of it: the 177 GB unzipped become about 0.8 GB of values, 2.5 to 3 GB
  with PostgreSQL's row overhead and indexes.
- Indexes, made after loading (as `sirene.py`'s `COMPANY_INDEXES`): `(siren)`;
  `(officer_siren)`; GIN on `extra.officer_words(last_name, first_names)`; btree on
  the person key, `(lower(unaccent(last_name)), first first name, born)`, for "this
  person's other companies".
- No position: a mandate is placed at its company's head office (`extra.company`
  where `head_office`), joined when searched.

## Steps

### 1. Access and measure ✅ (2026-12-03)

Measured and sampled without downloading the stock (its zip's index read from its
end, 14 of its files fetched by range): the findings are in "What there is" above.
The role labels: the Annuaire des Entreprises' table (`roles_dirigeants.json`,
84 codes), read at each import.

### 2. The import ✅ (2026-12-03)

Done: 14,160,504 mandates of 7,506,551 companies (89 % people, 10 % companies with a
SIREN, 0.8 % foreign companies named only); 83 % with the person's home town, 88 %
with a month of birth. Downloads: 5 MB/s, about 50 minutes for both files (FTP,
resumed if cut). The import: 10½ minutes (eight processes over the zip's files),
2.0 GB in the database (1.5 GB of rows, 0.5 GB of indexes: SIREN, officer's
SIREN, names' words, a name search in about 10 ms). 15,899 mandates (0.1 %) have a
role code the labels' table lacks (`0`, `59`, `32`, `31`, `CC`...): shown as the
code. What was planned:


- The download: 15.1 GB once, and the annual accounts' 4.3 GB beside it (kept, not
  imported), resumed if cut (a few hours at INPI's speed, to be
  seen); `offer()` gives the size.
- `inpi_rne.py`: the zip read in place (Python's `zipfile`, no extraction: 177 GB
  unzipped), one JSON file at a time (38 MB at most, read whole: no streaming parser
  needed), only the companies' powers kept, written to one CSV, one COPY, the indexes
  made. About 5,470 files: an hour or two, to be measured.
- Refreshing: a newer stock on the server is offered by the extra data menu, and the
  table is made again from it (no daily updates: they need INPI's API, later if ever).
- Tests: a sample formality per case (a person, a company-officer, a foreign company
  with no SIREN, no birth date, a sole trader giving no rows) read into rows; the
  CSV's columns in the table's order (as `test_sirene.py`).

### 3. In the app ✅ (2026-12-03)

Done as planned, but for the search's last name: a name matching more than 20,000
mandates (`MAX_MANDATES`) isn't searched, so "martin molsheim" finds no officers
(MARTIN alone: about 100,000 mandates, 11 s to place them all by distance) where
"jean martin molsheim" (5,600, 0.1 to 0.4 s) and a rare name with a town ("bourlett
molsheim") do. The query is read three ways: all a name, the last word a town, the
first word a town (the head office's town or postcode). A card's officers come in a
few milliseconds. The backend's new path, `/company/`, had to be added to the gate's
and the dev server's lists: a test now checks every route is in them. What was
planned:


- **The card** (`modules/details/company.ts`): "People", one line each: "Paul
  BOEHLER, gérant, since 2012 (born 1958)"; a company-officer: its name, clickable to
  its own card (its head office). Fetched when the card opens; the card shows at once,
  the section when it answers. Debug on: INPI's role code too.
- **The search box** (`search/officers.py`): a person's name finds the companies they
  run, nearest first: "jean martin molsheim" gives "Jean MARTIN, gérant of Boulangerie
  Martin, Molsheim". A result per mandate, kind `officer`, placed at the company's
  head office; picking it opens the company's card. Needs a last name and a first name
  or a town (a last name alone is too many: thousands of MARTIN).
- Tests: backend (the search's words, a result's shape, a company-officer), frontend
  (the card's lines: a person, a company, no date).

### Later, each on its own (backlog)

- Mayors and councillors (the register of elected officials): "maire de Molsheim".
- BODACC's insolvency proceedings: "in receivership since 2025" on the card.

## Size

| What | Download kept | In the database | In an export |
|---|---|---|---|
| RNE officers (14.2 million mandates, with home towns) | **15.1 GB** (measured) | **2.0 GB** (measured: 1.5 GB of rows, 0.5 GB of indexes) | about 0.7 GB |
| Annual accounts (kept for later) | **4.3 GB** (measured) | none yet | none |

The download can be dropped after the import (fetched again when refreshed), keeping
only the database's 2.0 GB; the extra data menu says so.

## Looked at before writing (reuse)

- The Annuaire des entreprises (open source, the State's company directory) imports
  the same stock: its parsing of the officers is the model for `inpi_rne.py`'s (which
  roles it keeps, the company-officers).
- curl already fetches FTP with resuming, and Python's `zipfile` reads one member of a
  zip at a time: no new package (SFTP's `paramiko` and streaming `ijson`, planned
  before measuring, aren't needed).

## To decide

- Personal data: these names are public by law (the register's purpose), published by
  INPI as open data; the app is for personal use and isn't published.
