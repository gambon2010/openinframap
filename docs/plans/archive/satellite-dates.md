# Satellite images of a chosen place, by date (plan, 2026-12-30)

Asked (spec 10.64): pick a square of the map, download recent Sentinel-2 images of it at
several dates, and go through them on a timeline. **The map's own satellite imagery isn't
replaced**; the images are saved apart and kept, so nothing is downloaded twice.

## What there is (measured 2026-12-30, on Strasbourg)

- **The images:** Sentinel-2, 10 m per pixel, a pass every 2 to 5 days, the latest one a day
  old. Free, no account: the catalogue *Earth Search* and the files on Amazon's open data.
  It goes back to November 2016 there. Microsoft's Planetary Computer has the same images,
  should the first one stop.
- **Only the square is read,** not the 110 km image it's cut from:

| Square | Read per date | Kept per date | Time |
|---|---|---|---|
| 6.5 km wide (a map tile of zoom 12) | 7 MB | 0.1 to 0.2 MB | 6 s |
| 13 km (zoom 11) | 22 MB | 0.4 MB | 11 s |
| 26 km (zoom 10) | 53 MB | 1.2 MB | 19 s |

  So all the clear dates of a year (about 35) for one square: some 240 MB read, 6 MB kept.
- **Clouds are the difficulty.** 102 days with an image in 2026, about 35 of them clear. The
  cloud figure of the catalogue is for the whole 110 km: on 11 December it said 41 % and the
  square was clear; on 4 December 56 %, and nothing could be seen.
- **The official cloud mask can be wrong:** on 14 November it says 0 % over the square, and
  the picture shows nothing but cloud. It also calls thin haze "cloud" when the ground shows
  (15 October). So a figure alone can't choose: **the dates are shown as small pictures**.
- The images of different dates line up exactly: only what changed moves.

## How it works

1. **Pick the place.** A button in the map's satellite controls shows a grid of 6.5 km
   squares; click one, or drag over several (up to 16, 26 km wide). Squares already saved are
   marked, with how many dates they hold.
2. **Choose the dates.** For a period (the last three months at first; back to 2016), a strip
   of small pictures, one per pass, the clearest marked. The cloudy ones are folded away, not
   hidden. Tick the dates, or **"All the clear ones"**, or **"One a month"** for a long story.
   The size to download is said before.
3. **Download.** In the background, with its progress; going on where it stopped if cut. A
   date already saved is never asked again, nor a small picture already seen.
4. **Look.** The images lie over the map in their squares only, under roads, names and your
   layers, over the background as over the map's imagery. A bar at the bottom, as the history's
   and the calendar's: ◀ play ▶, a slider with a mark per saved date, the date in words, ×.
   A date missing in one of several squares shows the last one before it, and says so.
5. **Compare.** Two dates side by side in the same place, with a line to drag between them.

**Later:** "Look for new dates" on a saved place lists only what came since. A saved place has
a name ("Port du Rhin"), found by the search, and can be deleted, saying what is freed.

**Without the internet,** everything saved works; only the search for dates says it can't.

**What is sent out:** the square's position, to the catalogue and to Amazon, and only when
you ask for dates or a download. Nothing about you or your layers. Someone who watches those
servers could tell which place is looked at.

## What tells a clear date

Both, on the square itself: the official mask, and the picture (the part of it that's white).
Clear: under 10 % in both. The two disagree: "to look at", its picture first. On the last 40
passes: 13 clear by both, 3 where they disagree strongly, the rest cloudy or in part.
Snow is white too: those dates will be "to look at", not thrown away.

## How it fits the code

- `web-backend/src/fork/satellite_dates/` (new): `catalogue.py` (the passes of a square),
  `clouds.py` (how clear, pure), `cut.py` (the square cut out of an image, by `rasterio`:
  well maintained, about 120 MB in the backend's image), `store.py` (the files),
  `downloads.py` (one at a time, in the background), `routes.py`.
- **Files:** `data/map/satellite-dates/<zoom>-<x>-<y>/<date>.webp`, the small pictures beside
  them, and `dates.json` (date, satellite, how clear, credit). One file per square and date:
  two places that overlap share them. The folder is the only one of `data/map` the backend
  may write in. The external drive takes it along.
- The places' names in the database (`userdata`, a new migration), shared by every account.
- `web/src/fork/modules/satellite-dates/` (new): the grid, the panel, the pictures' layer.
  The images are 1024 pixels wide, one per square, changed at once as the slider moves (the
  next ones loaded ahead).
- The bar of My layers' history (`timeline-bar.tsx`) becomes a shared part in `ui/`, as modules
  don't import each other.
- `docs/STYLE.md`: the grid, the strip, the comparing line, before drawing them.

## Steps

Each can be used on its own; tests first, the catalogue faked in them; tried in the real app.

1. **One square, its dates:** the catalogue, the small pictures, the download, the files.
2. **The timeline:** the images on the map, the bar, play.
3. **Several squares, saved places,** names, "Look for new dates", deleting.
4. **Comparing two dates.**

What must hold: a saved date is never downloaded again; a download cut leaves no half file; the
map's imagery is the same before and after; the seam between two passes doesn't show (the test
for this plan got it wrong at first: a pass covering part of a square was stretched);
everything saved shows with the internet off.

## Not planned at first

- **Radar images (Sentinel-1)** see through clouds and at night, but in grey and hard to read.
- **Finding what changed by itself** (new buildings, burnt land): possible from the same images.
- **Finer images:** 10 m shows a building or a field, not a car. Free finer ones have no dates
  this close together.
- **Tied to My layers' calendar,** the images following its date: easy once both exist.

## Decided, and changed while building (2026-12-30)

- Nothing is fetched by itself; every account downloads; deleting is for admins and whoever
  made the place.
- A size (1 to 4 squares across) is chosen, then a click, instead of dragging over squares:
  the map can still be moved while choosing.
- Files are `<x>-<y>/<day>.webp`, the small pictures `looks/<area>/<day>.webp` and `.json`.
- Dark winter days are brightened as they're drawn; the files stay as they were.
