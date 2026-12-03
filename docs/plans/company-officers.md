# The people behind companies (plan, 2026-12-03)

Asked (spec 10.127): add the public, open information about the people tied to a
company (presidents, managers, directors...), with an estimate of the space it takes,
and how it fits the code. Not started. The searches that use it (a person's other
companies, holding chains, filters) are planned apart: `company-search.md` (10.128).
Other people sources and the leak databases are in the backlog, not here.

## What there is (looked up 2026-12-03)

The companies' data already imported (SIRENE, `extradata/sirene.py`) names no one but
sole traders (their business is in their own name: 14.0 million; 3.2 million more hid
theirs). Who runs a company is in INPI's national business register (RNE):

- **What:** each company's officers: a person's last name, first names, role
  (président, gérant, directeur général, administrateur, commissaire aux comptes...),
  month and year of birth (never the day: the rules forbid it), since when; or a
  company as officer of another (its SIREN, its name).
- **Open:** yes, free, Licence Ouverte.
- **Access:** a personal account on data.inpi.fr, then technical access asked for in it
  ("Mes accès API / SFTP"); the stock and daily files on an SFTP server, JSON (INPI's
  "formalités" format, v4.0, June 2025).
- **How many:** 7.5 to 11.6 million mandates on 5 million companies (two reusers'
  counts disagree).
- **Not there:** home addresses; beneficial owners (closed to the public since the EU
  court's ruling of November 2022).

INPI's own pages (data.inpi.fr) refuse automated reading; what's above comes from
INPI's technical documentation on inpi.fr, the Annuaire des entreprises' open source
code (it imports the RNE's stock and daily files the same way) and two reusers.

**Why the month and year of birth are kept:** the RNE gives a person no identifier.
"Jean MARTIN, born 1964-03" is how two mandates are known to be one person's (the
other companies they run, `company-search.md`); without it every Jean Martin of France
is one person.

## How it fits the code

```
INPI SFTP ──(paramiko, step 2)──▶ data/downloads/extra/fr-inpi-rne/stock/*.zip, daily/*.json
                                       │ scripts/extradata/inpi_rne.py (ijson, streaming)
                                       ▼
                     officers.csv ──COPY──▶ extra.company_officer   (+ extra.officer_role)
                                                     │
            web-backend search/officers.py ◀─────────┤  (a person's name in the search box)
            web-backend company.py /company/{siren}/officers ◀── details/company.ts (the card)
```

Each piece follows one already there:

| Piece | Follows | What's new |
|---|---|---|
| `scripts/extradata/inpi_rne.py` | `sirene.py` (a `FrenchSource`, its `CHOICES`, `offer()` with the download's size, a CSV loaded by one COPY, indexes made after loading) | A login (`data/local/inpi-login.txt`, gitignored, like the debug login); SFTP instead of HTTPS |
| The SFTP download | `netsafe.py`, the one download helper | `netsafe` gains an SFTP fetch (`paramiko`, maintained), with the same retries, partial files and exit codes 75/76 (`lib/net.sh`) as its HTTPS one; nothing else downloads by SFTP |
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
    -- ...or a company
    officer_siren integer,
    officer_name text,
    CHECK ((last_name IS NULL) <> (officer_siren IS NULL AND officer_name IS NULL))
);
```

- Current mandates only (the stock has them; an ended one is dropped by the daily
  files).
- A company officer with no SIREN (a foreign company) keeps its name alone.
- Indexes, made after loading (as `sirene.py`'s `COMPANY_INDEXES`): `(siren)`;
  `(officer_siren)`; GIN on `extra.officer_words(last_name, first_names)`; btree on
  the person key, `(lower(unaccent(last_name)), first first name, born)`, for "this
  person's other companies".
- No position: a mandate is placed at its company's head office (`extra.company`
  where `head_office`), joined when searched.

## Steps

### 1. Access and measure (the owner first, then an hour)

The owner makes the data.inpi.fr account and asks for SFTP access (a personal account:
it can't be made for them), and saves its login in `data/local/inpi-login.txt`. Then:
list the stock, measure it, read a sample of the JSON against INPI's documentation
(the officers' place in a formality, the role codes, a company-officer's fields), and
fix the sizes and the table above where the sample says otherwise.

### 2. The import (a day)

- `netsafe`'s SFTP fetch, with a test against a local SFTP server (`paramiko`'s own
  test server, no network).
- `inpi_rne.py`: the stock once (one zip per day of history: hundreds of files), then
  the daily files since the last import; each read streaming (`ijson`: the stock is
  too big to load whole), only the officers kept, written to one CSV, one COPY, the
  indexes made.
- The daily files: a formality replaces the company's whole list of officers
  (`DELETE ... WHERE siren = ANY(...)` then the new rows), so an ended mandate goes.
- Tests: a sample formality per case (a person, a company-officer, a foreign company,
  no birth date, an ended mandate) read into rows; the CSV's columns in the table's
  order (as `test_sirene.py`).

### 3. In the app (a day)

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

## Size (estimates, to be measured in step 1)

| What | Download kept | In the database | In an export |
|---|---|---|---|
| RNE officers (7.5 to 11.6 million mandates) | 5 to 10 GB (compressed JSON stock; a guess: INPI gives no size before login) | 1 to 1.4 GB of rows, 0.6 to 0.8 GB of indexes: **1.6 to 2.2 GB** | 0.3 to 0.5 GB |

The download can be dropped after the import (made again from INPI's server when
refreshed), keeping only the database's 2 GB; the extra data menu says so.

## Looked at before writing (reuse)

- The Annuaire des entreprises (open source, the State's company directory) imports
  the same stock and daily files: its parsing of the officers is the model for
  `inpi_rne.py`'s (where the officers are in a formality, which roles it keeps).
- `ijson` (streaming JSON) and `paramiko` (SFTP): maintained, nothing hand-rolled.

## To decide

- Step 1 needs the owner's INPI account.
- Personal data: these names are public by law (the register's purpose), published by
  INPI as open data; the app is for personal use and isn't published.
