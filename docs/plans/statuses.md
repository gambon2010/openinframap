# Statuses on map features, kept in layers (plan, 2026-12-23)

Asked (spec 10.11): mark real things on the map (a substation, a bridge, a hospital, a
building) as damaged, destroyed and so on, as **a side's or a team's own assessment**,
not one truth for everyone. The first system (`archive/feature-status.md`) kept one
global status per feature in tables of its own, with its own history, board, rights and
power supply mode; it was removed on 2026-11-06 to be rebuilt simpler. Not started: the
questions at the end come first.

## The idea

**A status is an item in one of My layers**, like a symbol or a copy: a new kind of
item, tied to a map feature. Outside a layer there is no status.

What a team thinks is then what's in its layers, and nearly everything the first system
had to build comes with them:

| Needed | Already there |
|---|---|
| One side's view, another's | Layers, and who each is shared with (view or modify) |
| Who may set statuses | "Modify" on the layer: no right of its own |
| Hidden or shown | The layer's eye |
| History and playback | The change log, playback and situations |
| Undo, unsaved changes, two people changing the same one | The store (`undo.ts`, `reconcile.ts`) |
| Others seeing it live | The `changes` live event |
| Found by name | The search box's My layers items |
| Kept across map updates, in exports | The `userdata` schema |

No new table, no migration, no new backend route.

## What a status says

| Field | Values |
|---|---|
| State | **Working**, **Threatened**, **Damaged**, **Destroyed** |
| Not confirmed | a tick: a report nobody has checked (the old "Suspected damage") |
| Seen at | when it was seen: now, unless changed |
| Note | free text: who said so, what's broken, under repair |

Eight states became four and a tick. "Unknown" is having no status; "Repaired" is
Working, the history keeping what it was before; "Under repair" is Damaged with a note.
Who set it and when it was saved come from the layer.

"Seen at" also prepares time on items (10.5): the same field would place a status on a
timeline.

## Setting one

- **In the feature's details** (left panel): a "Status" section, from My layers through
  `addDetailsExtra`. It has the four states as chips (`oim-on`), the tick, "Seen at"
  and the note, and names the layer it goes in: the active one, which can be changed
  there. Clicking the state that's on takes the status off.
- **Other layers' statuses** are listed under it, a line each ("Red side: Destroyed, not
  confirmed · seen 14:05"), for the layers shown.
- **On its card** in My layers: the same fields, and the feature's name.
- **Several at once** (step 3): Shift + drag a box, as the copy tool does
  (`map/tools/copy-box.ts`), then one state for all.
- Nothing is sent until Save, as for any item.

**What can have one:** what can be copied today (`canCopy`): power, telecoms, water, oil
and gas, sites, and buildings. Not roads, railways or bridges at first: they come from
the background map, whose pieces have no lasting identity (see "Later").

## On the map

- **A coloured outline**, a ring around a point and a casing along a line or an area's
  edge, and from zoom 12 **a badge** with a sign, so it doesn't rely on colour alone (the
  look chosen for the first system):

  | State | Colour | Badge |
  |---|---|---|
  | Working | green | `✓` |
  | Threatened | yellow | `⚠` |
  | Damaged | orange | `!` |
  | Destroyed | black | `✕` |

  Not confirmed: the outline dashed (a point's ring faded) and `?` added to the badge.
- Drawn over the feature, which keeps its own look, and still there when the feature's
  own layer is switched off.
- **Two layers shown, one feature:** the layer highest in the list is drawn, with a small
  mark when another one shown says something else. The details list them all.

## How it's tied to the feature

The item keeps what it's about (`about`), and its own copy of the shape:

- **OpenStreetMap features:** the tile layer and the OSM id. **Buildings:** the
  background map's building id, as copied buildings.
- **Open data** (`extra.*`: Agence ORE's substations, facilities): **by place**. Their ids
  are numbered again at each import, so an id kept today would name another substation
  tomorrow. The tile layer and the point's coordinates to about a metre are kept
  instead.
- **The shape** (from `/userdata/source-feature`, as a copy's), so a status shows without
  a lookup, in playback, in exports, and if the feature leaves the map one day.

**One status per feature in a layer:** setting it again changes the item. Two people
setting one at the same moment both keep theirs: the latest "Seen at" is shown, and the
card offers to remove the other. (An item id made from the feature's would have settled
it, but Save refuses an id deleted before.)

**A line** is one OpenStreetMap way, often a few spans: the status is on the piece
clicked, as its copy is.

## How it fits the code

| Piece | Follows | What's new |
|---|---|---|
| `userlayers/kinds/status.ts`, a line in `KINDS` | `building.ts` (its shape fixed, a card of its own) | `drawn: 'status'`; not movable |
| `userlayers/model/status.ts` (+ `.constants.ts`) | `sidc.ts` | The states and their looks; `about` made from a map feature and compared; a layer's status of a feature. Pure, tested first |
| `FeatureProps` | `copy`, `floors` | `status?: { state, unconfirmed, seen_at, about }`; the note is `notes`, the name `name` |
| `userlayers/map/render-status.ts` | `render-measures.ts` | The outline and badge layers; which layer wins for a feature |
| `userlayers/ui/status-form.ts` | `ui/editor/controls.ts` | The chips, tick, time and note, shared by the details and the card |
| `userlayers/status-details.ts` | `modules/grid/index.ts`'s use of `addDetailsExtra` | The details' section, drawn again when the store changes |
| `map/tools/copy.ts` | itself | "Which map feature is this" taken out, used by both |
| `outliner/groups.ts`, `legend.ts`, `playback.ts`, `io/formats.ts` | their other kinds | A "Statuses" group; the states in a print's legend; "Damaged → Destroyed" in the history; written to and read from GeoJSON and KML |

`store.ts` (417 lines) and `render.ts` (412) are already over the 400-line guide: the
new code goes in files of its own, not in them.

## Steps

Each can be used on its own, tests first, checked in the real app.

1. **Set and see one:** the model, the kind, the section in the details, the outline and
   badge on the map, the card. The largest step: about 500 lines with its tests.
2. **At home in My layers:** the list's group, several layers on one feature, the
   history's words, the legend, export and import. About 250 lines.
3. **Several at once:** the box, and setting or removing for all those selected. About
   200 lines.

Checks that matter most:

- a status on an open-data substation is still on the same one after its data is
  imported again;
- two accounts, two layers, one substation: each sees only its own until one is shared;
- playback and a situation show the statuses as they were;
- export to GeoJSON, import, the same statuses.

## Left out

- **Power supply** and **"what loses its connection"**: dropped (10.134).
- **Stock, capacity, fuel** (12.2): in the note for now.
- **A status board:** My layers' list, filter and search do most of it. Again if the
  list isn't enough.
- **A right to set statuses:** the layer's sharing decides.

## Later

- **Roads, railways and bridges:** a status by place on the background map's pieces, or
  their shapes from OpenStreetMap. A bridge can be marked today with a symbol.
- **Agence ORE's lines** (19.9 million low and medium voltage pieces): they come from
  tiles, without a lasting id.
- **Time on items** (10.5), from "Seen at".
- **The simulation:** a game master's layer as what's true, each team's layer what it
  knows, a report copying a status from one to the other. Nothing to prepare: statuses
  are items, and items can already move between layers.

## To decide

1. **The four states and the "not confirmed" tick:** enough, or is one missing? A real
   candidate is who holds it (captured), which could also stay a symbol's job.
2. **"Working" on the map:** a green outline ("checked, fine") as proposed, or shown only
   in the details, as the first system did?
3. **Two layers saying different things:** the highest layer with a mark, as proposed, or
   both badges side by side?
