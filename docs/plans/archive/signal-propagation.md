# Radio range and building heights (specs 10.58, 10.149, 10.150; final plan, 2026-12-31)

Asked: how far a radio reaches, given the terrain and the buildings (2026-11-20); accurate
building heights, in the 3D view too; landmarks counted by their parts; reflections, so that a
radio heard only by way of the cathedral shows as heard (2026-12-31).

## What it does

**A radio on the map.** A new measuring tool in My layers, beside the line of sight: choose a
kind of radio, click, and the ground it reaches is coloured. Like any item it's saved, named,
shared, dated and undone; moving it computes it again.

**Its card** says what is asked, in words:

- the radio: *walkie-talkie (PMR446)*, *VHF or UHF handheld*, *vehicle radio*, *fixed station
  or relay*, *LoRa*, or *Other*, which opens the figures: frequency, power, antenna gain, the
  weakest signal heard;
- the antenna's height above the ground, and the height of the radio at the other end;
- trees and buildings: counted or not, as tall as said (the line of sight's fields);
- reflections off tall buildings: counted or not.

**Its colours:** strong, usable, at the limit; nothing where it isn't heard. Three steps, not a
smooth rainbow: the model is several decibels out, and finer colours would claim more than it knows. The
card says the area covered and that it's an estimate. **Heard only by reflection** is hatched, so
it's never taken for a sure link; a click there names the building it comes from.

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
signals bouncing several times along a street, indoors.

**Reflections aren't in P.1812**, nor in Longley-Rice: step 5 adds them.

## The steps

### 1. Real building heights (France), for everything (spec 10.149)

Asked (2026-12-31): the heights used in the 3D view too, not only for radio.

**Kept in one place, the background map itself** (`data/map/offline-maps/france.pmtiles`), in the
`height` each building already has there when OpenStreetMap gives one. The 3D view, the line of
sight, the zoomed out buildings and a building's card all read that field already; radio will
too. No table, no second file, and it goes on the external drive with the map.

- **Download:** IGN's BD TOPO, **one département at a time** (`scripts/offline_maps/`, beside
  the aerial photos, which work the same way): downloaded, its buildings' outlines and heights
  taken out into a small working file, the rest deleted, then the next. About 300 MB each, so
  about 29 GB in all (from the first six; France in one file is 25 GB, but 144 GB unpacked: too
  much for this disk). A few GB of room is enough. Stopped, it goes on where it was. One request
  at a time, spaced out: IGN's server stops answering when asked quickly (seen 2026-12-31).
- **How good it is**, asked of IGN's server (2026-12-31): 95 to 99 % of buildings have a height,
  in Strasbourg, Paris, Obernai, a Vosges valley and rural Creuse. In central Strasbourg most
  are given to 2.5 m, some to 1 m.
- **Matching, when the map is made** (`tools/basemap`, where buildings get their numbers): each
  OpenStreetMap building takes the height of the IGN building it overlaps most; none if they
  barely overlap. A height in OpenStreetMap comes first. IGN's has its own mark, so a building's
  card says "IGN" beside it.
- One building over several of IGN's (a block drawn as one): the height covering the most of it.
- Without a height from either: 5 m as now, and the card doesn't claim one.
- **Landmarks by their parts, everywhere.** The 3D view does it already; the line of sight
  doesn't: it counts Strasbourg's cathedral as a block 142 m tall over its whole ground, and the
  Eiffel Tower as one of 330 m (checked 2026-12-31). Where a building has parts, they replace its
  outline: the nave 40 m, the spire alone 142 m. A part hanging over nothing (the Eiffel
  Tower's first floor) doesn't block what passes under it. One rule in the backend
  (`terrain/obstacles.py`), so the line of sight and the radio agree.
- **Tried on Bas-Rhin first**, looked at in 3D (Strasbourg, Obernai) and the share matched
  counted, then the map of France is made again (about 25 minutes) and the export.
- Not in it: roof shapes and spires, unless OpenStreetMap draws the building's parts (IGN gives
  the cathedral 54 m).
- IGN's laser survey (LiDAR HD, every 50 cm, about 10 cm exact) has the trees too, but comes as one
  file per km²: later, for a chosen area, if wanted.

**Done (2026-12-31)** for all 89 départements.

### 2. The formula, tried (nothing on the map)

- crc-covlib in the backend's image, built in a separate stage so the compiler doesn't stay.
- Compared with the test paths published with `Py1812`: within 0.1 dB, or the difference is
  understood.
- Our heights handed to it from memory (its own files aren't used), and timed on 720
  directions over 30 km. Target: under 10 s once trees and buildings are ready.
- The ITU's two climate maps can't be passed on with the software: over France the two values are
  set by hand, if this step confirms the library accepts that.
- **If it fails on accuracy or speed, stop and say so** before going on.

**Done (2026-12-31).** 63 cases of the published paths: 0.000000003 dB apart at most. 720
directions over 30 km, a point every 30 m: 0.6 s (target 10 s). Called point by point from Python it took 19 s,
so a small C++ function computes a whole direction (`radio/native/losses.cpp`). It also goes
past the library's outer layer, which ignores the air's refractivity it's given (0.16 dB, seen
on a 96 km path).

### 3. The grid of heights (backend, `web-backend/src/fork/radio/`)

- `ground.py`: the elevations around a point as one grid, from the terrain's reader.
- `clutter.py`: trees and buildings on the same grid, from the reader the line of sight uses
  (`terrain/obstacles.py`), one small file per tile in `data/map/radio/`; made again when the
  background map changes. From a read-only drive: kept in memory.
- Outside France nothing is added: the terrain there holds much of them already
  (`terrain/bare_ground.py`).
- Trees and buildings around the antenna itself are left out within 30 m, as for the line of sight.

**Done (2026-12-31)**, but for the last two points, which go with the directions (step 4). 30 km
around Strasbourg: 13 s the first time (several processes), 3 s after; 100 km: 72 s, then 10 s.
At 100 km the grid takes 2.1 GB of memory: step 4 has to read it in rings, coarser further out.

### 4. The reach, and its picture

- `reach.py`: 720 directions from the radio, out to where the power alone would no longer be
  enough, or the horizon, 100 km at most. Past 30 km, coarser terrain (50 m).
- `picture.py`: the three steps as an image, and the area covered. The same question again gets
  the kept answer.
- A computation can be cancelled (the radio moved meanwhile), and says how far it is.
- Tests: over flat ground the published value; a ridge casts a shadow; a taller antenna never
  hears less; more power never reaches less.

**Done (2026-12-31).** Asked at `/radio/reach` (`radio/__init__.py`), again every half second
until it's ready; no longer asked for, it stops. Computed to 10 km, then 30, then 100, only
while still heard near the end. Past 30 km the terrain is read every 50 m, not 25 (memory).
In an area already read: 3 s to 30 km, about 18 s to 100. The first time there, a minute or more on a
busy computer, most of it the disk. A walkie-talkie at Obernai: 106 km², up to 22 km away on
the slopes facing it. Where the terrain files stop while it's still heard (the German border),
the answer says so.

### 5. Reflections off tall buildings (spec 10.150)

**It does happen as described.** Worked out for a walkie-talkie (446 MHz, 0.5 W) 2 km from a
rough wall 100 m by 45 m, and a listener 500 m from the wall: the reflection arrives about 30 dB
weaker than a clear view would give (a thousandth), yet with about 20 dB to spare.

- **How:** each tall building the radio lights up is taken as a second, much weaker transmitter,
  standing on its walls. Its strength comes from the signal reaching it, the walls' area and
  angle, and how much a wall scatters (the published "effective roughness" model). Its own reach
  is then computed by step 4, terrain and buildings included. The powers add up.
- **Which buildings:** the 200 that could send back most (large, tall, near, seen from the
  radio), landmarks by their parts.
- One bounce only. Streets where a signal bounces many times aren't modelled, nor are cliffs and
  hillsides at first.
- **Checked against an independent tool:** Sionna RT (NVIDIA's ray tracer, free) follows every
  ray, and also runs on the processor (this computer's graphics cards are AMD). On central
  Strasbourg, the same radio in both: the places reached only by the cathedral should agree. It's
  a tool for the check, not part of the app: it's meant for a district, not for 30 km.
- **If they don't agree, stop and say so:** reflections then stay out rather than mislead.
- How much a real wall scatters isn't known building by building: one value for them all. So a
  reflection says "may be heard", never "will".

**Done (2026-12-31), the click's explanation apart** (which building a reflection comes from: with the
card, step 6). `radio/walls.py`, `radio/reflections.py`; asked with `reflections=1`.

Checked against Sionna RT (8 radios, 250 places each, 446 MHz):

| | Result |
|---|---|
| One metal wall | the same to 0.1 dB |
| The cathedral alone, straight lines only | where both have a signal, the middle difference is 0.1 dB, half within -3 to +5 |
| Every tall building of central Strasbourg | of the 1,065 places Sionna hears by reflection, 964 (91 %) are found here; the middle difference is 1.5 dB, half within -3 to +7 |

**Here 435 more places are heard.** Sionna gets no signal at all in 241 of them: it was run without the bending
over roofs, which our formula counts on the way to a wall and from it. That is likely most of the
difference, not proved. So the reflections are an estimate on the generous side: drawn hatched, never mixed
with what's heard directly.

The check found two faults, both corrected: a tall building's walls were taken as one point at their
average height (the cathedral never showed over the roofs), and the cathedral's openwork spire was cut at
76 m (in the line of sight too: a part over a gap smaller than what stands below it now counts).

### 6. On the map

- The tool, the card, the presets, the picture under the roads' names, the legend, printing,
  the search and My layers' list; `docs/STYLE.md` first.
- The colours apart from the statuses' and the line of sight's (green, yellow, red mean
  something else there).
- Hidden with its layer; the item holds the settings, not the picture: another computer
  computes its own, so a shared layer stays small.

**Done (2026-12-31).** The tool is among the measuring ones (W). The handheld preset became two,
VHF and UHF: they don't reach alike. The picture has a pixel every 30 m (up to 3,600 across).

### 7. Two points, and several radios

- The line of sight's panel: the signal, the margin, the clear zone.
- What all the chosen radios reach.

**Done (2026-12-31).** With a radio chosen, the profile bends as radio waves do (a third less than the
Earth's curve, against a seventh for light). The common ground is drawn in the browser, from the
radios' pictures; the others' are hidden meanwhile.

## Known limits, said in the card

- Reflections: one bounce, typical walls.
- An estimate: real signals vary by 5 to 10 dB from any such model, more in town.
- A forest counts as a solid block at its height; in winter, or at low frequencies, a signal
  passes better.
- A radio inside a building or a vehicle hears less than shown.

## Decided (2026-12-31)

- The radios: the presets above.
- Building heights for all of France, kept in the background map, first.
- Landmarks by their parts; reflections included.
- All the steps, one after the other.

Stops, to talk before going on: Bas-Rhin's matching poor (step 1), the library not accurate or
too slow (step 2), reflections not confirmed (step 5).
