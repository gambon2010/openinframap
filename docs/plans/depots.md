# Depots and what they're used for (plan, 2026-12-30)

Asked (spec 10.60): large food and logistics depots missing from OpenStreetMap. Knowing
that a building is a depot is useful; **knowing what it's used for is what matters**. So
the plan is about the use first, the layer second.

## What there is (France, measured 2026-12-30)

| | Source | How many |
|---|---|---|
| Warehouses over 500 t of goods, operating (rubriques 1510, 1511) | ICPE register, downloaded already | 3,895; half are over 113,000 m³, 758 over 300,000 m³ |
| of which with a volume | the same | 3,845 |
| of which matched to a company by SIRET | SIRENE, imported already | 3,728; 782 of these companies have closed there since |
| of which with an inspection listed | Géorisques, public PDFs, **not downloaded** | 3,804 |
| Distribution centres and wholesalers | OpenStreetMap, on the map already | 166 and 523 |

The register leaves out the warehouses under the "declaration" regime (the smaller ones)
and names the operator, often a landlord. Pro à Pro in Duppigheim isn't in it: SIRENE has
it, as 46.90Z (general wholesale), without a headcount.

## What tells the use

Four clues, the surest first:

1. **The inspection report.** The inspector says what the site does: "stockage de vins",
   "systèmes d'éclairage", "serviettes et nappes en papier", "pour le compte de son
   client FREUDENBERG", "le locataire NIPPON EXPRESS".
2. **The company's activity** (SIRENE): 46.34Z is drinks wholesale, 10.x a food factory,
   21.x medicines. Says something for 2,003 of the 3,895. The other 1,892 are landlords,
   general logistics, carriers, head offices or unknown: "a warehouse", no more.
3. **What it's allowed to store** (the register's other rubriques): 1511 cold stores, 4755
   spirits, 4331 flammable liquids, 4510 products dangerous for water, 2663 plastics.
   1,083 of those 1,892 have such a clue. It's what *may* be there, not what is.
4. **The operator's name:** Lidl, Auchan, U Logistique (supermarkets), STEF (chilled and
   frozen food), IKEA (furniture).

What the reports give, on 60 of the 1,892 hard cases (up to 3 reports each): 26 have a
summary that can be read as text, about 10 of them naming the goods. Others name the goods
or tenants further on, in the findings. 7 have no file. About 4 files in 10 are scans, which
need reading by OCR (Tesseract, installed here; tried on one, read well).

**So not every depot will get an answer.** A landlord's building let to several tenants
often stays "unknown", and is shown so rather than guessed.

## On the map

A new entry in Data layers, **Depots and warehouses**, off at first, with its key row. One
sign, a colour and a small picture per use, each use switched alone:

- food: general, **cold** (chilled, frozen), drinks
- supermarket chains' own depots
- medicines and medical goods
- dangerous goods (chemicals, flammable liquids, gas, pesticides)
- parcels and express
- cars and spare parts
- building materials, furniture, household goods
- clothes; paper and packaging
- a factory's own store
- general logistics (several kinds of goods, known as such)
- **unknown**

The largest first: over 300,000 m³ from zoom 6, over 100,000 from 8, the rest from 10.

The card says: the use; **why** ("Inspection report of 3 June 2026: *…*", or "activity
declared to INSEE") with a link to the report; who runs it and who owns it, when known;
the tenants named; the volume; what it may store; Seveso status; the date of the clue.
Three levels, in words: **stated** (a report says so), **declared** (the activity),
**may be** (the rubriques or the name alone). A "may be" is drawn as unknown, its
possibility in the card, as the military sites do.

A company closed there since the register was updated: "the operator may have changed".
Neighbouring companies aren't shown as tenants: tried on the landlords, most were
unrelated (a clinic's supplier, a temp agency).

A depot already on the map from OpenStreetMap is drawn once, with this use added. In the
ICPE layer, a warehouse isn't drawn a second time while this layer is on.

As everything on the map: found by the search, copied into a layer, given a status or a
note.

## How it fits the code

- `scripts/extradata/georisques_icpe.py`: also keeps each site's SIRET, rubrique numbers
  and warehouse volume. No new download.
- `scripts/extradata/icpe_reports.py` (new): downloads the reports, takes their text (OCR
  for the scans), keeps the **text only**, in `data/downloads/extra/fr-icpe-reports/`.
  Resumes where it stopped; offline afterwards.
- `schema/fork/depot-uses.sql` (new): the words, activities and rubriques, a row each with
  the use they mean, as `site-rules.sql` does for military sites.
- `schema/fork/depot-overrides.sql` (new): what was read by hand, with its reason.
- `schema/fork/depots.sql` (new): one table, `depot` (use, how sure, why, operator,
  volume, zoom, place). Run by the build and `rebuild-sql.sh`.
- `tegola/layers.fork.yml`; `web/src/fork/modules/depots/` (new): entry, drawing, key, card.
- `docs/STYLE.md`: the signs and colours, before drawing them.

## Steps

Each can be used on its own, tests first, checked in the real app.

1. **The layer, from what's here:** the register's 3,895 warehouses, the use from the
   activity, the rubriques and the name. About half get a use.
2. **The reports:** download, text, OCR; the use, tenants and owner from their words, with
   the sentence as the reason. At the sample's pace (60 sites in 70 s) about an hour and a
   quarter of download, plus the OCR, unattended.
3. **By hand:** the largest still unknown, one by one, as the military sites: every one
   over 300,000 m³, then down the list. Search the web where the reports say nothing.
4. **Smaller depots, from SIRENE** (Pro à Pro): wholesalers and warehouses not in the
   register. 20,461 with 10 employees or more, far too many of them offices, and a
   headcount limit would miss Pro à Pro. So: only those on or beside a large building.
   Starts by measuring how many that leaves; **stops to check with you** if the result is
   mostly noise.

One rebuild and one export at the end of each step.

Checks that matter most:

- Dartess in Izon is wine, SCI Longueil in Longueil-Sainte-Marie lighting, STEF in
  Duppigheim cold food, each with its reason;
- Pro à Pro in Duppigheim shows after step 4;
- a landlord with no report stays unknown;
- 100 sites drawn at random and read by hand: how many uses are wrong, written here.

## To decide

1. **Factories' own warehouses** (over 1,000: food, chemicals, medicines): in the layer
   under their own switch, off at first (recommended), or left out?
2. **The reports' PDFs:** the text only (recommended), or the files too, to open them
   offline? Around 7 GB going by the sample.
