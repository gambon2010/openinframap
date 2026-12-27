# Landmarks for finding your way (plan, 2026-12-27)

Asked (spec 10.84): marks that help find where you are by looking around: hilltops with
their name and altitude, tall towers, amateur radio repeaters. Built 2026-12-27, as planned but for what
"As built" says. The ANFR's radio sites were on the map already, and peaks and passes in
the search.

## What there is (France, measured 2026-12-27)

| | Source | How many |
|---|---|---|
| Peaks and volcanoes with a name | OpenStreetMap, already in `search_place_more` | 23,367, of which 19,005 with an altitude |
| Named passes | the same | 6,671, of which 5,387 with an altitude |
| Masts and towers of 50 m or more | OpenStreetMap, already in `osm_mast` | 1,948 |
| Radio supports of 50 m or more (not buildings) | ANFR, already in `extra.radio_site` | 2,792; 1,728 of them stand by an OpenStreetMap one |
| Amateur repeaters | the REF's list (r-e-f.org): one page, a table | 1,474 entries (one per band and mode) and 151 beacons, at 919 places |

- Peaks and towers need **no download**: only SQL, tiles and drawing.
- Repeaters need a **new source**. OpenStreetMap has 27 in France, the ANFR none (it
  doesn't publish amateur stations). The REF's table gives each one's callsign, place,
  state (active, stopped...), altitude, frequencies, shift, tone and mode, and a
  10-character locator, which is good to a few tens of metres.

## On the map

A new group in Data layers, **Landmarks**, with three entries, each with its key row.
All off at first: they're for when you need them.

- **Peaks:** a small brown triangle, the name and the altitude under it ("Grand Ballon
  1424 m"). Passes: the same with a pass sign, from zoom 12. Drawn all at once, 23,000
  peaks would be a carpet, so **the ones that dominate come first**: a peak shows from
  the zoom where it's the highest around.

  | From zoom | Highest within about | Peaks |
  |---|---|---|
  | 6 | 50 km | 60 |
  | 8 | 20 km | 277 |
  | 10 | 8 km | 1,135 |
  | 11 | 3 km | 4,362 |
  | 13 | every one | 23,367 |

  A peak without an altitude takes the terrain's (the backend reads it already), marked
  "about".
- **Tall towers:** a tower sign with its height ("120 m"): from zoom 8 those of 100 m or
  more, from 10 those of 50 m or more. A mast, a tower, a water tower and a lighthouse
  each have their own sign, as you see them from afar. One in both sources is drawn once:
  OpenStreetMap's place, the ANFR's height when it has none.
- **Amateur repeaters:** an antenna sign from zoom 8, the callsign from 11. One mark per
  place; its card lists every repeater there (frequency out and in, tone, mode,
  coverage given). Only the active ones; the others with a tick in the key, off at first.

A click opens a card, as everything. All three can be copied into a layer, and have a
status: a destroyed relay or tower is worth marking.

## How it fits the code

- `schema/fork/landmarks.sql` (new): one table, `landmark` (kind, name, height or
  altitude, the zoom it shows from, its place). It reads `search_place_more`, `osm_mast`,
  `osm_water_tower` and `extra.radio_site`; run after `search-places` by the build and
  `rebuild-sql.sh`.
- `scripts/extradata/ref_repeaters.py` (new): the source `fr-ref-repeaters`, one download
  of 2.4 MB, offline afterwards like the others. It stops with a clear message if the
  page's columns change, and leaves what was imported.
- `tegola/layers.fork.yml`: the tile layers.
- `web/src/fork/modules/landmarks/` (new): the entries, drawing, key and cards.
- `docs/STYLE.md`: the three signs, before drawing them.

## Steps

Each can be used on its own, tests first, checked in the real app.

1. **Peaks and passes:** the table, its tiles, the drawing. About 300 lines.
2. **Tall towers:** the two sources joined, the signs. About 200 lines.
3. **Amateur repeaters:** the download, the card. About 300 lines.

Checks that matter most:

- the Grand Ballon shows at zoom 8, and the names stay readable at zooms 10 to 12 in the
  Alps;
- a mast in both sources is drawn once;
- a repeater's place falls on its mast on the aerial photos (three tried by hand).

## Left out, for now

- **Chimneys, wind turbines, silos, church towers.** Wind turbines are in the power layer.
  For the others, the aviation service (SIA) publishes France's obstacles of 50 m or more
  (100 m in towns) as a spreadsheet, renewed every four weeks, says its circular. Its
  download wasn't tried: worth a look after step 2, as it would complete the towers too.
- **What can be seen from here:** which landmarks are in sight from a point. The line of
  sight already answers for one; all of them at once would be a feature of its own.

## Decided (2026-12-27)

Off at first; towers from 50 m.

## As built

- The missing altitudes are read from the terrain when the database is built
  (`terrain/peak_heights.py`), not when the map is drawn: they count in which peak
  dominates.
- An altitude or height that can't be (a peak above Mont Blanc, a water tower of 178 m)
  is taken as not given: one would hide every peak around it.
- Church towers of 50 m or more are in: both sources had them.
