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

The clues, the surest first:

1. **The site's public documents** (Géorisques): inspection reports and the prefect's
   orders. The inspector says what is there: "l'unique locataire est CULTURA", "dédié à un
   unique client : EURODEP, distributeur de produits pharmaceutiques", "des pare-chocs en
   cellules 2 et 3 et des pneus et jantes en cellule 1".
2. **The approved food sites** (Ministry of Agriculture, one PDF, updated daily, with SIRETs):
   2,433 cold stores, 304 rewrapping plants. 104 of the hard cases below are on it.
3. **The activity in the company's own words** (INPI's register, on disk already, by SIRET):
   "Stockage logistique vente de mobilier de bureau". Names goods for about 280 of the hard
   cases; often only "entreposage", and nothing useful for a landlord.
4. **The company's activity code** (SIRENE): 46.34Z is drinks wholesale, 10.x a food factory,
   21.x medicines. Says something for 2,003 of the 3,895. The other 1,892, **the hard
   cases**, are landlords, general logistics, carriers, head offices or unknown.
5. **Who else is registered at exactly the same address** (SIRENE), of a depot's trade: 332
   more of the hard cases. A lead to a tenant, not a proof. (Companies merely nearby were
   tried too: mostly unrelated.)
6. **What it's allowed to store** (the register's other rubriques): 1511 cold stores, 4755
   spirits, 4331 flammable liquids. What *may* be there, not what is.
7. **The operator's name:** Lidl, U Logistique (supermarkets), STEF (chilled food), Aldi
   behind "Immaldi".
8. **The web**, by hand: press releases of leases, landlords' pages. Tried on three: one
   answered (Ablaincourt: Intermarché), one unclear, one nothing.

Measured on 60 hard cases drawn at random, read by hand:

| What was read | Goods or use known | Only a tenant's name | Nothing |
|---|---|---|---|
| The latest reports' summary only (first version of this plan) | about 7 | | |
| Every document, up to 8 per site, scans included | 34 | 6 | 20 |
| The other sources too (2, 3, 5, 7) | 37 | 6 | 17 |

So **about 6 in 10 of the hard cases** should get a use, 7 in 10 at least a tenant. The
others stay "unknown", shown so rather than guessed. Three quarters of the files are scans
or have unreadable text: OCR (Tesseract, installed here) read nearly all of them.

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
What says so, in words: an official document, the company's own description, the list of
approved food sites, its declared activity, its name, or the web. What only *may* be (the
rubriques) is a line of its own, "Allowed to store", and the depot stays unknown.

A company closed there since the register was updated: "the operator may have changed".
Companies at exactly the same address are listed as "also registered here", never as the
tenant. A use comes with its date: tenants change (one building went from Intermarché to
Stellantis batteries in a year), and an old document (2007) is said to be one.

In the ICPE layer a warehouse's dot is at the same place, so its sign covers it. The sites
from OpenStreetMap stay as they are: only 58 of its supermarket and wholesale depots are
within 300 m of one of these.

As everything on the map: found by the search, copied into a layer, given a status or a
note.

## How it fits the code

- `scripts/extradata/warehouses.py` (new): the register's warehouses, with their SIRET,
  rubriques and volume. No new download.
- `scripts/extradata/depots.py` (new): loads them and the approved food sites, by SIRET.
- `scripts/depot_documents.py` (new): downloads the documents, takes their text (OCR for the
  scans), keeps the **text only**, in `data/sources/extra/fr-icpe-documents/`. Resumes
  where it stopped; offline afterwards.
- `schema/fork/depot-uses.sql` (new): the activities, a row each with the use they mean, and
  the table of what was found by hand.
- `schema/fork/depot-findings.sql` (new): what was read by hand, with its sentence.
- `schema/fork/depots.sql` (new): one table, `depot` (use, how sure, why, operator,
  volume, zoom, place). Run by the build and `rebuild-sql.sh`.
- `tegola/layers.fork.yml`; `web/src/fork/modules/depots/` (new): entry, drawing, key, card.
- `docs/STYLE.md`: the signs and colours, before drawing them.

## Steps

Each can be used on its own, tests first, checked in the real app.

1. **The layer, from what's here:** the register's 3,895 warehouses, the use from the
   activity code, INPI's words, the food sites and the name. A little over half get a use.
2. **The documents:** the latest of each site, the hard cases first; a site's older ones only
   when the latest doesn't tell (`--whole`). One request every 10 seconds: Géorisques stopped
   answering at about 100 a minute (2026-12-30). Géorisques
   closed on 2026-12-31 at about 18:00 for the New Year weekend, until Monday 4 January:
   its closing page had been kept as 482 documents that say nothing (the script now stops at
   a web page). Left: the latest document of those 482, then the older ones of the silent sites
   over 300,000 m³, then of those over 100,000.
3. **Reading what they say:** a script pulls out the sentences that name goods, tenants or
   clients; they're then read one by one, as the military sites were: a standard clause
   ("à l'exclusion des produits...") looks like an answer to a script. Then the web for the
   largest still unknown, those over 300,000 m³ first.
4. **Smaller depots, from SIRENE** (Pro à Pro), and the approved cold stores: wholesalers
   and warehouses not in the register. 20,461 with 10 employees or more, far too many of them offices, and a
   headcount limit would miss Pro à Pro. So: only those on or beside a large building.
   Starts by measuring how many that leaves; **stops to check with you** if the result is
   mostly noise.

One rebuild and one export at the end of each step.

Checks that matter most:

- Dartess in Izon is wine, SCI Longueil in Longueil-Sainte-Marie lighting, STEF in
  Duppigheim cold food, each with its reason;
- Pro à Pro in Duppigheim shows after step 4;
- Prologis Moissy II DC4 is Cultura's, Prologis Copernic medicines (both only in scans);
- a landlord with no document that says stays unknown;
- 100 sites drawn at random and read by hand: how many uses are wrong, written here.
  First draw (60 large, 40 smaller, before the documents were all in): 3 wrong, all large
  and all from the activity code (a bookseller under "household goods", a farm cooperative
  under "chemicals", household appliances under "electronics"). So the 550 large depots
  with nothing but an activity were read one by one: 76 set by hand, and three rules
  corrected (appliances are home goods, books and stationery paper, builders tell nothing).
  Then (2026-12-31, the latest document of 482 of the 3,895 sites still missing) the 605
  warehouses, other than factories' own, known only by their activity or the food list were
  compared with what their document says: 59 set by hand, 20 of them supermarket chains'
  depots shown as cold food.

## Decided

- **Factories' own warehouses** (over 1,000) are in the layer, under their own switch, off
  at first (2026-12-30).
- **The documents' PDFs** aren't kept, only their text: the card quotes the sentence, and
  links to the original online. Keeping the hard cases' files would take about 13 GB
  (2026-12-30).

**The final refresh is `bash scripts/rebuild-sql.sh --objects`** (about an hour, not 20 minutes): the
objects' loader was split on 2027-01-01, which the plain refresh refuses until the objects are read again.
