# Radio range (spec 10.58; plan, 2026-12-31)

Asked (2026-11-20): how far a radio reaches, given the terrain and the buildings.

## What it does

**A radio on the map.** A new measuring tool in My layers, beside the line of sight: choose a
kind of radio, click, and the ground it reaches is coloured. Like any item it's saved, named,
shared, dated and undone; moving it computes it again.

**Its card** says what is asked, in words:

- the radio: *walkie-talkie (PMR446)*, *VHF or UHF handheld*, *vehicle radio*, *fixed station
  or relay*, *LoRa*, or *Other*, which opens the figures: frequency, power, antenna gain, the
  weakest signal heard;
- the antenna's height above the ground, and the height of the radio at the other end;
- trees and buildings: counted or not, as tall as said (the line of sight's fields).

**Its colours:** strong, usable, at the limit; nothing where it isn't heard. Three steps, not a
smooth rainbow: the model is several decibels out, and finer colours would claim more than it knows. The
card says the area covered and that it's an estimate.

**Between two points**, the line of sight's panel gets a radio choice: the signal at the other
end, its margin, and on the chart the zone that has to stay clear around the line (Fresnel).

**Several radios:** each has its reach; the overlap shows where both are heard. A choice shows
only what *all* the chosen radios reach: where a relay could stand between two of them.

## What there is to build on (measured 2026-12-31)

| | |
|---|---|
| Terrain, 30 km around a point in the Vosges foothills, 12.7 m a pixel | read in 0.6 s |
| The same at 6.3 m | 2.5 s |
| Trees and buildings: a background tile (0.8 km) decoded and drawn on the grid | 24 ms |
| … so 30 km around, about 4,300 tiles | about 100 s on one core, once |
| The signal along 720 directions, 1,000 points each, a simple test formula | 1 s |

So the slow part is trees and buildings, and only the first time in an area: kept as small
files, and made on several cores at once (this computer has 32 threads).

**Building heights are the weak point:** of 12,048 buildings in the 100 tiles tried, 44 have a
height in OpenStreetMap. The rest count as 5 m, right for a house, wrong for a block of flats.
IGN's BD TOPO gives heights: step 1.

## Which formula

**ITU-R P.1812**, the international recommendation for this very question (30 MHz to 6 GHz,
from about 250 m): hills, the Earth's curve, and trees and buildings by their height along the
way. The older Longley-Rice (NTIA's ITM) knows only the ground, and starts at 1 km.

It isn't written again here. The Canadian Communications Research Centre's **crc-covlib**
(C++, called from Python, MIT, updated in August 2026) has P.1812 and Longley-Rice,
takes heights of the ground and of what stands on it, and can run in several threads. It isn't
on PyPI: it's compiled when the backend's Docker image is built, at a fixed version. Step 2
checks it does what it says before anything is built on it; if not, the Python version by the
author of the ITU's own reference (`Py1812`) is there to compare with, or to use.

Not covered: below 30 MHz (CB, and short waves bouncing off the sky: another subject), jamming,
reflections in streets, indoors.

## The steps

### 1. Real building heights (France), for everything (spec 10.149)

Asked (2026-12-31): the heights used in the 3D view too, not only for radio.

**Kept in one place, the background map itself** (`data/map/offline-maps/france.pmtiles`), in the
`height` each building already has there when OpenStreetMap gives one. The 3D view, the line of
sight, the zoomed out buildings and a building's card all read that field already; radio will
too. No table, no second file, and it goes on the external drive with the map.

- **Download:** IGN's BD TOPO, all of France: 16 GB compressed, into `data/downloads/`. Only
  the buildings' outlines and heights are taken out of it, into a small working file; the 16 GB
  can go once that's made (asked first).
- **How good it is**, asked of IGN's server (2026-12-31): 95 to 99 % of buildings have a height,
  in Strasbourg, Paris, Obernai, a Vosges valley and rural Creuse. In central Strasbourg most
  are given to 2.5 m, some to 1 m.
- **Matching, when the map is made** (`tools/basemap`, where buildings get their numbers): each
  OpenStreetMap building takes the height of the IGN building it overlaps most; none if they
  barely overlap. A height in OpenStreetMap comes first. IGN's has its own mark, so a building's
  card says "IGN" beside it.
- One building over several of IGN's (a block drawn as one): the height covering the most of it.
- Without a height from either: 5 m as now, and the card doesn't claim one.
- **Tried on Bas-Rhin first**, looked at in 3D (Strasbourg, Obernai) and the share matched
  counted, then the map of France is made again (about 25 minutes) and the export.
- Not in it: roof shapes and spires (Strasbourg's cathedral is 54 m in IGN's data, its body, not
  its spire). Where OpenStreetMap draws a building's parts, the 3D view keeps using them.
- IGN's laser survey (LiDAR HD, every 50 cm, about 10 cm exact) has the trees too, but comes as one
  file per km²: later, for a chosen area, if wanted.

### 2. The formula, tried (nothing on the map)

- crc-covlib in the backend's image, built in a separate stage so the compiler doesn't stay.
- Compared with the test paths published with `Py1812`: within 0.1 dB, or the difference is
  understood.
- Our heights handed to it from memory (its own files aren't used), and timed on 720
  directions over 30 km. Target: under 10 s once trees and buildings are ready.
- The ITU's two climate maps can't be passed on with the software: over France the two values are
  set by hand, if this step confirms the library accepts that.
- **If it fails on accuracy or speed, stop and say so** before going on.

### 3. The grid of heights (backend, `web-backend/src/fork/radio/`)

- `ground.py`: the elevations around a point as one grid, from the terrain's reader.
- `clutter.py`: trees and buildings on the same grid, from the reader the line of sight uses
  (`terrain/obstacles.py`), one small file per tile in `data/map/radio/`; made again when the
  background map changes. From a read-only drive: kept in memory.
- Outside France nothing is added: the terrain there holds much of them already
  (`terrain/bare_ground.py`).
- Trees and buildings around the antenna itself are left out within 30 m, as for the line of sight.

### 4. The reach, and its picture

- `reach.py`: 720 directions from the radio, out to where the power alone would no longer be
  enough, or the horizon, 100 km at most. Past 30 km, coarser terrain (25 m).
- `picture.py`: the three steps as an image, and the area covered. The same question again gets
  the kept answer.
- A computation can be cancelled (the radio moved meanwhile), and says how far it is.
- Tests: over flat ground the published value; a ridge casts a shadow; a taller antenna never
  hears less; more power never reaches less.

### 5. On the map

- The tool, the card, the presets, the picture under the roads' names, the legend, printing,
  the search and My layers' list; `docs/STYLE.md` first.
- The colours apart from the statuses' and the line of sight's (green, yellow, red mean
  something else there).
- Hidden with its layer; the item holds the settings, not the picture: another computer
  computes its own, so a shared layer stays small.

### 6. Two points, and several radios

- The line of sight's panel: the signal, the margin, the clear zone.
- What all the chosen radios reach.

## Known limits, said in the card

- An estimate: real signals vary by 5 to 10 dB from any such model, more in town.
- A forest counts as a solid block at its height; in winter, or at low frequencies, a signal
  passes better.
- A radio inside a building or a vehicle hears less than shown.

## To decide

1. **Which radios:** the presets above (decided 2026-12-31).
2. **Real building heights:** all of France, 16 GB to download from IGN?
