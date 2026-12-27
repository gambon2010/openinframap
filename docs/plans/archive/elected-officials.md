# Elected officials (plan, 2026-12-03)

Asked (spec 10.130): the elected officials of the national register ("maire de
Molsheim"), then (2026-12-03) their political labels, and a plan for building it all.
Steps 1 to 4 done (2026-12-03): finished. The other people sources stay in the backlog (spec 10.129). Builds on the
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

- **Municipal 2026, the candidates** ("Listes candidates", one file per round: round
  1 145 MB, round 2 21 MB): every candidate of every list, with its commune, its
  number on the panels, its name, **its political label** (code and wording: "LDVC",
  "Liste divers centre"), the candidate's names on the ballot. **What's used.**
- **Municipal 2026, each commune's results** (round 1 14.4 MB, round 2 0.9 MB): each
  list's name ("Molsheim Ensemble"), head, label, votes (and %), seats on the council
  and the community council. Gives a councillor their list's name and score.
- **Municipal 2026, the elected candidates** ("Candidats Elus": 35 MB and 3.3 MB):
  names, **full date of birth**, commune, the list's label, but not which list. Looked
  at and not used: joined by date of birth it matched 97.7 % of the councillors (not
  those who replaced one since March), and their list was certain for only 72 % (two
  unlabelled lists winning seats in a small commune are told apart by nothing).
- **What the label is:** the prefecture's classification of the list ("nuance"), not
  the person's party: everyone on a list has the list's. About 65 % of the candidates
  were on lists with **no label** (Maire-info): small communes mostly show none. The
  25 codes' wording comes with the candidates' file ("Liste divers centre", shown as
  "Divers centre").
- **Deputies and senators:** their parliamentary group (closer to a real party), from
  the Assemblée nationale's and the Sénat's own open data, matched by name and date of
  birth. Departmental and regional councillors: the 2021 elections' results, the same
  way. Later steps (below), when wanted.

## How it fits the code

```
data.gouv.fr ──(netsafe download)──▶ data/downloads/extra/fr-elected/   register/*.csv, municipal-2026/*.csv
                         │ scripts/extradata/elected.py (csv, one file at a time)
                         ▼
     extra.elected_mandate (+ label, list, votes) ◀── joined by commune and names, as loaded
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
-- One row per mandate (575,674 for France; 130 MB with its list's columns and indexes).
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
(`extra.officer_words`). 109 MB with the indexes. Downloads: 77 MB of the register and 181 MB of
the election, kept (`--refresh` downloads them again).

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

### 2. The labels joined ✅ (2026-12-03)

`extradata/elected_lists.py`. Each commune's council was elected in one round (the
second where there was one): that round's candidates of the lists that won seats,
each with their list's name, label and share of the votes (the results), joined to
the register's municipal and community mandates by commune, last name and first name
(accents, case and punctuation left out), as the mandates are loaded (an `UPDATE`
after left a dead copy of each row: 228 MB instead of 130). Namesakes on two lists of
one commune are left unlabelled (18 councillors in France), never guessed. A replacement since
March, the next on the list, is matched too. The labels' wording in
`extra.political_label`.
Measured: 501,267 of 504,374 municipal councillors (99.4 %) and 61,727 of 62,981
community councillors have their list; 98,280 municipal ones a label (the rest's lists
had none). The 3,107 without: a name spelt otherwise on the ballot ("HICKMAN" for
"HICKMANN", a married name), never guessed. 801,868 candidates read, 107 s for the
whole import, 1.3 GB of memory; 130 MB in the database.
Tests: `scripts/tests/test_elected_lists.py` (the files read; the join on a throwaway
database: accents, a namesake in another commune, namesakes on two lists, a councillor
on no list, a community councillor).

### 3. The search ✅ (2026-12-03)

`search/elected.py`, kind `elected`: an office word (maire, adjoint(s), conseil,
conseiller(s), élu(s)) with a commune's name or INSEE code ("maire de molsheim",
"maire du mans", "adjoints au maire de la rochelle", "conseil municipal 67300"; the
name exact, or its start while typing), the mayor first, then the deputy mayors in
order; else a person's name (`officers.py`'s readings and `MAX_MANDATES`), with their
commune's name if given ("furst molsheim"). All ranked with the big places (tier 0),
a query that is exactly the person's names an exact match (rank 0: "laurent furst"
before four sole traders of that name). Each at their commune's town hall:
`search_town_hall` in `search-places.sql`, OpenStreetMap's `amenity=townhall` in
the commune (34,719 of 34,746 communes have one; else the commune's point), the
council's picked by `oim_town_hall_rank` (a name "Hôtel de ville", then "Mairie (de
<commune>)", annexes, merged former communes', arrondissements' and neighbourhoods'
last: Paris, Lyon, Marseille, Strasbourg each at their Hôtel de ville). Only a
commune's mandates (municipal, community, district councillors): deputies, senators,
departmental and regional councillors wait for their areas (below). The list's line
(`modules/extra/elected.ts`): "Maire, Molsheim · Divers". Picked: the town hall, its
name and line (a person's card: step 4).
Measured: the elected officials' query 10 ms ("jean martin": 142 mandates), the
office's 0.1 to 0.3 s for the whole search. Checked in the app: "maire de molsheim",
"adjoints molsheim", "furst molsheim".
Tests: `tests/fork/test_search_elected.py`, `modules/extra/elected.test.ts`.

### 4. The cards ✅ (2026-12-03)

Done as below, but the council is asked at the card's point (`/elected/council?lon=&lat=`:
a town picked has no INSEE code, its point is in its commune) and a person by a key
(`/elected/person/{key}`, `extra.elected_person`: names and date of birth hashed, so
the date never leaves the database). A member's list is named only when it isn't the
majority's (Paris's list name, 90 characters, on 103 lines hid the opposition).
Checked: Molsheim (one list, 29 members), Paris (three lists, 163), "maire de paris",
"adjoints strasbourg", a councillor's card from Molsheim's council (mayor, president of
the community of communes, regional councillor).

- **A commune's card** (a commune or postcode picked in the search; today a bare
  panel): its council: the mayor first, the deputies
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
  companies" (`companies-and-people.md`, step 4).

## Size and time

| What | Download | In the database | Work |
|---|---|---|---|
| The register | 77 MB | 109 MB (measured) | step 1 ✅ |
| Municipal candidates and results (labels, lists) | 181 MB | 21 MB more (measured: 130 MB in all) | step 2 ✅ |
| The search, the cards | | | steps 3 and 4 ✅ |
| **In all** | **258 MB** | **130 MB** | **about 2 days** |

## Looked at before writing (reuse)

- The register's and the 2026 municipal results' and candidates' pages on data.gouv.fr
  (files, sizes, columns read from their first lines, the discussions' known gaps);
  Maire-info on the share of unlabelled lists. The two ways of joining the labels
  measured on the whole of France before choosing (step 2).
- The import, the search and the cards reuse the companies' officers' pieces as they
  are; no new package (Python's `csv` reads the files).

## To decide (the plan's choice in bold, until said otherwise)

- **Dates of birth:** published in full; **kept in full** (they tell a person's
  mandates apart from a namesake's, and will match INPI's officers later), shown as
  the year only, as the officers'.
- **Which files:** **all of the register's**, but the mayors' (it repeats the
  municipal councillors'), the labels for municipal mandates first.
