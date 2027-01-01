# Shops and places on the map: open or closed, phone, website (done 2027-01-01)

Asked (spec 10.154): clicking a place on the map shows its opening hours and the like, as
Google Maps does.

## What there is (measured 2026-12-31)

OpenStreetMap's points of interest are in the database already (`osm_object`, `search_poi`):

| | Places |
|---|---|
| All | 1,322,929 |
| With a phone number | 440,692 |
| With opening hours | 399,133 |
| With a website | 380,809 |
| Saying whether a wheelchair gets in | 178,669 |
| With a cuisine (restaurants) | 77,478 |

It depends on the trade: hours are known for 96 % of post offices, 80 % of banks, 54 % of
bakeries, 36 % of restaurants, 4 % of hotels. No prices, reviews or crowds: nobody publishes
them for use without the internet.

**What shows it today:** the search's result cards (hours as OpenStreetMap writes them:
"Mo-Fr 08:00-12:00"), a building's "What's inside", and since today the cards of pharmacies,
hospitals and fuel stations. **Shops and restaurants aren't drawn on the map**, so there is
nothing to click.

## The card

One block, the same in every card that knows any of it, right under the name:

- **Open** (green) or **Closed** (red), then what comes next: "Open, closes at 19:00", "Closed,
  opens tomorrow at 08:30", "Closing soon" in the last half hour. Clicked, it unfolds the week, one
  line a day, today in bold. The words say it too, not the colour alone.
- Public holidays: counted when the hours mention them; otherwise, on a holiday, "Hours may
  differ today".
- What can't be read ("on appointment", free text) is shown as written, with no Open or Closed.
- Phone, website, address, then what the trade calls for: cuisine, takeaway, delivery, outdoor
  seating, wheelchair access, cash or card, wifi.
- **The date the hours were last checked**, when OpenStreetMap has it; else the data's own date.
  The hours are as old as the last data update, and nothing says a shop has closed since.
- Where two sources differ (fuel, pharmacies), both sets of hours, each with its source, and Open
  or Closed only if they agree.

## On the map

A new entry in Data layers, **Shops and services**, off at first:

- small round signs in the style of Critical sites, one colour per family: food shops, eating and
  drinking, other shops, services (bank, post, hairdresser), hotels, leisure and culture. A tick
  box each in the key.
- from zoom 16, the best known first (with a website, hours or a brand) and all of them from 18;
- **what Critical sites draws already (pharmacies, town halls, fuel stations...) isn't drawn again**
  (STYLE, *One thing, one place*);
- a filter **Open now** in the key;
- what's left out is the search's list (benches, car parks...: `poi.sql`), so both agree.

Clicking a search result or a line of "What's inside" opens the same card.

## How it fits the code

- **Hours:** the `opening_hours` package (the reference reader of this format, updated this week, works
  offline, knows France's holidays). Large (7 MB unpacked), so loaded only when a card or
  the filter needs it. One new file wraps it, `core/opening-hours.ts`: open, next change, week.
- **Card block:** `ui/place-card.tsx`, used by the search, `modules/sites/official.tsx`, `modules/indoor`
  and the new layer. Their own ways of writing hours and phones go.
- **Layer:** `modules/shops/` (style, families, key), tiles from `search_poi` through Tegola, a family
  column in `schema/fork/poi.sql`. "Open now" is worked out in the browser for what's on screen.
- **Time:** the place's own (Europe/Paris in France), not the computer's.

## Steps

1. **The hours read:** `core/opening-hours.ts`, tested on 200 real values from the database, with
   the share it can't read written here.
2. **The block in the cards there are:** sites, fuel, search, "What's inside". No rebuild.
3. **The layer**, its signs and its key. A rebuild of the search's tables only (minutes).
4. **Open now.** Tried with the busiest view (central Paris): if it slows the map, only from zoom 17.
5. Docs, export.

## Decided (2027-01-01)

Shops and services are off at first, and the six families have a tick box each.

## As built (differences)

- A sign per trade (bread, scissors, a bank...) in its family's colour, not one per family.
- A line of "What's inside" unfolds what's known in place: a card of its own would have closed the
  building's list and floors.
- The hours go in the table's first row, as every other value, rather than a block under the name.
- No date of last check is said so, rather than replaced by the data's date.
- Of 3,000 real values, 10 can't be read (0.3 %).
