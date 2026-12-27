# A click selects the whole thing (plan, 2026-12-27)

Asked (spec 10.108): clicking a street or a contour line selects all of it, not the piece
under the pointer. Built 2026-12-27, as planned but
for what "As built" says.

## What's cut today, and why

The background map's tiles cut everything at their edges, and a street is several pieces in
OpenStreetMap too (Sierentz's Rue Rogg-Haas: 3). Checked 2026-12-27:

| Clicked | Lit today | Whole? |
|---|---|---|
| Power lines, substations, sites, pipelines | the backend's whole shape | yes |
| Agence ORE's lines, buildings, trams and metro | joined | yes |
| **Roads and streets** | the piece clicked | **no** |
| **Railways** | the piece clicked | **no** |
| **Contour lines** | the piece clicked | **no** |

Water, forests and the like aren't clicked: nothing to do.

## Streets, roads and railways: from the database

The search already knows what a whole street is: the touching pieces of one name in one
commune (`search-places.sql`). But it keeps only the group's extent, not its shape. **It
will keep the shape too** (`search_place_more.shape`), so a click and the search agree on
what a street is.

- **What's whole:**
  - a **street**: its name, in its commune (as in the search);
  - a **motorway or trunk road**, and a road with a number and no name: its number
    ("A 35"), all the touching pieces (`osm_ref_way`, which has them);
  - a **railway line**: its name or its SNCF code, the same way.
- **How:** `GET /background/whole?kind=&name=&ref=&lon=&lat=` gives the shape the point is
  on. By name and place, not by id: the tiles have no ids below zoom 14.
- **Meanwhile** the piece clicked is lit at once, then the whole: the highlight does that
  already for power lines (`showWhole`).
- **The details** gain a row, "Length": the street's.
- **The search gains it for free:** a street, river or forest picked in the search box is
  lit whole, where today there's a ring at one point.
- **Cost:** about 450 MB in the database (France: 443 MB of shapes, to 5 m), and
  `search-places.sql` run again (5 minutes when last timed). The export grows too.

A street without name or number: the piece, as today.

## Contour lines: on the screen

Following a contour to its end was tried on the real terrain, and **it isn't what one
wants**: in the hills, a line winds round everything.

| Where, at zoom 14 | Line | Followed | Took |
|---|---|---|---|
| Sierentz | 290 m | 1,108 km, over 400 tiles, not finished | 9.4 s |
| Alps | 3,170 m | 153 km, 72 tiles | 1.7 s |
| Vosges, a summit | 1,420 m | 0.1 km, whole | at once |

So **the line is lit as far as the screen shows it, and goes on as the map moves**:

- the pieces of that height in the tiles loaded, joined where they touch at tile edges,
  starting from the one clicked: this line, not every line at 290 m;
- worked out again when the map has moved or zoomed (`idle`), while it's selected;
- zoomed out, a height that isn't drawn (290 m, when lines are every 20 m) isn't lit, and
  comes back when zoomed in.

All in the browser: no backend, no wait.

## How it fits the code

- `schema/fork/search-places.sql`: the column; `web-backend/src/fork/background/whole.py`
  (new): the route.
- `ui/highlight.ts`: a module can say how to get a feature's whole shape
  (`addWholeShape(layerPrefix, load)`); `modules/roads/` gives its own.
- `core/join-lines.ts` (new, pure): the pieces touching the first, step by step;
  `modules/terrain/contour-highlight.ts` (new): follows the map, as
  `roads/lane-highlight.ts` does for trams.

## Steps

Each can be used on its own, tests first, checked in the real app.

1. **Contour lines:** the browser only. About 150 lines.
2. **Streets, and picked in the search:** the column, the route, the highlight, the
   length. About 250 lines, and the database step.
3. **Numbered roads and railways:** the same route on `osm_ref_way`. About 100 lines.

Checks that matter most:

- two streets of one name in neighbouring villages: only the one clicked;
- a street at zoom 12 and at 16 gives the same shape;
- two different contour lines of one height side by side: only the one clicked, also
  after moving the map.

## Left out

- **Renaming a copied street** (asked with it): roads can't be copied since 2026-11-26,
  so there's nothing to rename. To be taken up if copying them comes back.

## Decided (2026-12-27)

A motorway clicked: all of it, across France.

## As built

- **The shapes in a table of their own** (`search_place_shape`), not a column: the search
  reads `search_place_more` whole pages at a time, and they're twice its size.
- **Tertiary roads' numbers too** (`osm_ref_way`): most départementales are tertiary, and
  weren't there.
- **What's one road by its number:** a motorway's (A) or national road's (N) number and a
  railway line's code are France's only one: all its pieces, wherever they are. Each
  département has its own D 1: the pieces touching the one clicked.
- **The length** counts a dual carriageway or a station's tracks once.
