# Elected officials (plan, 2026-12-03)

Asked (spec 10.130): the elected officials of the national register ("maire de
Molsheim"), then (2026-12-03) their political labels, and a plan for building it all.
Step 1 done (2026-12-03). The other people sources stay in the backlog (spec 10.129). Builds on the
companies' officers (`archive/company-officers.md`): the same shapes for a person, a
search result and a card, the same import's pattern.

## What there is (looked at 2026-12-03)

### The register: who holds which mandate

The Ministry of the Interior's **Répertoire national des élus** on data.gouv.fr
(dataset `5c34c4d1634f4173183a64f1`; not INPI's register, though both are called
"RNE": the code calls this one `elected`). Licence Ouverte 2.0, no account, refreshed
quarterly (last 2026-11-20, after the March 2026 municipal elections). One CSV a kind
of mandate (`;`-separated, UTF-8, a header row), **81 MB in all**:

| File | Size | Rows (about, from its size) | What places it |
|---|---|---|---|
| Municipal councillors (`cm`) | 65.2 MB | 470,000 | commune (INSEE code) |
| Community councillors (`epci`) | 10.3 MB | 70,000 | the EPCI's SIREN, and their commune |
| Mayors (`mai`) | 4.3 MB | 35,000 | commune (not read: the municipal councillors' file has them, office's date included) |
| Departmental councillors (`cd`) | 0.5 MB | 4,000 | canton (code and name) |
| Regional councillors (`cr`), Corsica's and overseas assemblies (`ma`) | 0.3 MB | 2,500 | region, collectivity |
| District councillors of Paris, Lyon, Marseille (`ca`) | 0.2 MB | 1,000 | arrondissement |
| Deputies (`dep`), senators (`sen`), MEPs (`rpe`) | 0.1 MB | 1,000 | constituency, département |
| French people abroad's councillors (`consfde`, `afe`) | 0.1 MB | 500 | consular district |

Columns (the mayors'): département, commune's INSEE code and name, last name, first
name, sex, **full date of birth**, socio-professional category (code and label), when
the mandate and the office began. The councillors' files add the office ("1er adjoint
au maire", "2eme Vice-président du conseil communautaire") and nationality. No address,
no contact, **no party**. A person with several mandates is a row in each file; no
identifier: names and date of birth tell them apart. Known gaps (data.gouv.fr's
discussions): some communes missing from the mayors' and EPCI files at times, the
office's label empty for a few.

### The political labels: the election results

The register says nothing of politics; the same ministry's **election results** do:

- **Municipal 2026, the elected candidates** ("Candidats Elus", one file per round):
  round 1 34.8 MB, round 2 3.3 MB (and Paris, Lyon, Marseille's districts' apart, 0.1
  MB). Columns: last name, first name, **full date of birth**, sex, profession's code,
  département, commune's INSEE code, elected to the EPCI too, **the list's political
  label** (`CODE_NUANCE_DE_LISTE`: "LDVC"), the round. Name, date of birth and commune
  are the register's: a **sure match**, mandate for mandate.
- **Municipal 2026, each commune's results** (round 1 14.4 MB, round 2 0.9 MB): each
  list's name ("Molsheim Ensemble"), head, label, votes (and %), seats on the council
  and the community council. Gives a councillor their list's name and score.
- **What the label is:** the prefecture's classification of the list ("nuance"), not
  the person's party: everyone on a list has the list's. About 65 % of the candidates
  were on lists with **no label** (Maire-info): small communes mostly show none. The
  codes' meanings are in the ministry's circular on the nuances (about 25 codes:
  extreme left, LFI, communist, socialist, union of the left, various left, ecologist,
  various, regionalist, centre, union of the right, LR, various right, RN, Reconquête,
  extreme right...): a small table in the code, with its source, and a test that every
  code in the files has a label.
- **Deputies and senators:** their parliamentary group (closer to a real party), from
  the Assemblée nationale's and the Sénat's own open data, matched by name and date of
  birth. Departmental and regional councillors: the 2021 elections' results, the same
  way. Later steps (below), when wanted.

## How it fits the code

```
data.gouv.fr ──(netsafe download)──▶ data/downloads/extra/fr-elected/   register/*.csv, municipal-2026/*.csv
                         │ scripts/extradata/elected.py (csv, one file at a time)
                         ▼
     extra.elected_mandate (+ label, list, votes) ◀── joined by names, date of birth, commune
     extra.political_label (code → label)
                         │
     web-backend search/elected.py ("maire de molsheim", "jean martin")
     web-backend commune.py /commune/{code}/council ──▶ details/commune.ts (a commune's card)
```

| Piece | Follows | What's new |
|---|---|---|
| `scripts/extradata/elected.py` | `inpi_rne.py`, `sirene.py` (a `FrenchSource`, its `CHOICES`, `offer()` with the downloads' size, one COPY, indexes after loading) | The register's files read by kind; the results' files joined in; mandates outside the region's départements left out |
| The downloads | `netsafe.py` (resumed, the size checked) | The files' URLs read from data.gouv.fr's API (its dataset's resources), so a quarterly refresh needs no code change |
| `extra.elected_mandate`, `extra.political_label` | `extra.company_officer`, `extra.officer_role` | Added to `FEATURE_TABLES` (`test_extra_schema.py`); `extra.officer_words` reused for the names' index |
| `web-backend/src/fork/search/elected.py` | `search/officers.py` (name readings, `MAX_MANDATES`), `communes.py` (a commune by name or code) | An office and a place, or a name |
| A mandate's place | `communes.py`'s commune point | The commune's town hall when OpenStreetMap has it (`osm_object`, `amenity=townhall` in the commune: 37,000 in France), else the commune's point |
| `web-backend/src/fork/commune.py` | `company.py` (`/company/{siren}/officers`) | `/commune/{code}/council`; `/commune` added to the gate's and the dev server's paths (`test_one_source.py` checks) |
| A commune's card, a person's card | `details/company.ts` ("People" fetched when it opens) | The council; a person's offices together |

## The tables

```sql
-- One row per mandate (575,674 for France).
CREATE TABLE IF NOT EXISTS extra.elected_mandate (
    source text NOT NULL REFERENCES extra.source ON DELETE CASCADE,
    kind text NOT NULL,             -- the register's file: 'mai', 'cm', 'epci', 'cd', 'dep'...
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
    office_since date,
    -- From the election's results (municipal mandates; others later):
    label text,                     -- the list's political label's code ("LDVC"), none if unlabelled
    list_name text,                 -- "Molsheim Ensemble"
    list_votes_pct real,            -- its share of the votes cast, the round it was elected
    elected_round smallint
);
CREATE TABLE IF NOT EXISTS extra.political_label (
    code text PRIMARY KEY,          -- "LDVC"
    label text NOT NULL             -- "Divers centre"
);
```

Indexes after loading: `(commune)`, `(kind, area_code)`, GIN on the names' words
(`extra.officer_words`). 109 MB with the indexes. Downloads: 77 MB + 53 MB of results,
kept (`--refresh` downloads them again).

## Steps

### 1. The register imported ✅ (2026-12-03)

`extradata/elected.py` (`KINDS`: which columns place each kind), the table, the extra
data menu's choice "Elected officials", `extra_data.py import fr-elected`; the files'
URLs from data.gouv.fr's listing. Measured: 575,674 mandates for France (cm 504,374,
epci 62,981, cd 3,929, cr 1,666, ca 1,027, dep 548, consfde 441, sen 327, ma 211, afe
89, rpe 81), 109 MB, 40 s; "jean martin" in the names' index: 87 mandates, 0.7 ms.
Found on the way: the mayors' file repeats the councillors' "Maire" rows (left out); a
mayor who is also "maire délégué" of a merged former commune has two rows (712);
Alsace's 6AE, Lyon's 69M and Corsica's assembly (94, the Val-de-Marne's code, in the
collectivity's column) placed in their départements; the French abroad's and the MEPs
kept in every French region. Tests: `scripts/tests/test_elected.py`.

### 2. The labels joined (half a day)

The municipal results' elected candidates (both rounds) joined to the register's
municipal mandates by last name, first name, date of birth and commune (all
accents and case left out); each commune's results give the list's name and score; the
labels' table from the circular. Measured then: how many mandates matched (expected:
nearly all the municipal ones; the misses listed in the import's log: a name corrected
since, a councillor who replaced one who left). A mandate that doesn't match keeps no
label (never guessed).
Tests (first): a match, a namesake in another commune not matched, a miss kept
unlabelled, a list's name and score, every code in the sample files labelled.

### 3. The search (half a day)

`search/elected.py`, kind `elected`: an office word (maire, adjoint, conseiller,
député, sénateur, président...) with a place, a commune's name or INSEE code read as
`communes.py` reads it ("maire de molsheim", "maire molsheim", "adjoints molsheim"),
ranked with the communes (tier 0: when "maire de X" is typed, the mayor is the
answer); or a person's name (the readings and `MAX_MANDATES` of `officers.py`), ranked
with the companies' officers. Each placed at the town hall, else the commune. The list
line: "Maire de Molsheim · Divers centre".
Tests (first): the query's readings, a result's shape and rank, a commune with no
mayor in the register (a known gap) giving no result rather than a wrong one.

### 4. The cards (half a day)

- **A commune's card** (a commune or postcode picked in the search; today a bare
  panel): its council from `/commune/{code}/council`: the mayor first, the deputies
  (adjoints) in order, then the councillors; each list's name, label and seats ("Molsheim
  Ensemble, divers centre: 23 seats").
- **A person's card** (a mandate picked): their offices together (mayor, community
  councillor...), born (the year), profession's category, their list and its label.
- Debug on: the label's code and the register's file.
Tests (first): the council's order, a line with and without a label, a person's
offices together.

Then the app checked in a browser (Molsheim's council, "maire de molsheim", a person
with two mandates), the docs (architecture, user's guide, history, this plan
archived), a re-export.

### Later, each on its own (on request)

- **Deputies' and senators' groups:** the Assemblée nationale's and the Sénat's open
  data (their group, and a deputy's party for public funding), joined by name and date
  of birth.
- **Departmental and regional councillors' labels:** the 2021 elections' elected
  candidates, the same join.
- **Cantons and constituencies on the map:** their outlines aren't imported
  (OpenStreetMap has cantons as `boundary=political`; IGN's ADMIN EXPRESS too); until
  then those mandates are found by name and département only.
- **One person in both registers:** an elected official who runs companies, matched
  with INPI's officers by last name, first first name and month of birth (INPI's has
  only the month): "Also runs: SCI X (gérant)" on their card, "Maire de Molsheim" on
  the officer's line of a company's card, said as "probably the same person"
  (namesakes born the same month). Goes with spec 10.128's "a person's other
  companies" (`company-search.md`, part 4).

## Size and time

| What | Download | In the database | Work |
|---|---|---|---|
| The register | 77 MB | 109 MB (measured) | step 1 ✅ |
| Municipal results (labels, lists) | 53 MB | about 30 MB more in the mandates' rows | step 2 |
| The search, the cards | | | steps 3 and 4 |
| **In all** | **130 MB** | **about 140 MB** | **about 2 days** |

## Looked at before writing (reuse)

- The register's and the 2026 municipal results' pages on data.gouv.fr (files, sizes,
  columns read from their first lines, the discussions' known gaps); Maire-info on the
  share of unlabelled lists.
- The import, the search and the cards reuse the companies' officers' pieces as they
  are; no new package (Python's `csv` reads the files).

## To decide (the plan's choice in bold, until said otherwise)

- **Dates of birth:** published in full; **kept in full** (they make the match with
  the results sure), shown as the year only, as the officers'.
- **Which files:** **all of the register's**, but the mayors' (it repeats the
  municipal councillors'), the labels for municipal mandates first.
