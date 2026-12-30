# Tactical graphics with two versions: chosen before drawing, named alike everywhere (plan, 2026-12-30)

Asked (spec 9.39): clearer names in the list for the graphics that exist in two versions,
for example Block as a task or as an obstacle. Done 2026-12-30, pictures for all.

## What there is (since 2026-11-06, spec 9.29)

Six graphics have two versions (`graphics/variants.ts`):

| Graphic | One version | The other |
|---|---|---|
| Block, Disrupt, Fix | Task (black: what a unit does) | Obstacle (green: what an obstacle does) |
| Main attack, Supporting attack, Aviation | Axis of advance (wide arrow) | Direction of attack (thin arrow) |

The picker has one row for each, with "Task / Obstacle" written under its name; the item's
card switches between the two after it's drawn.

## What's wrong with it

1. **The version can't be chosen in the picker.** It always draws the first one. Picking
   Block in the *Obstacles* category draws the black task, which then has to be switched.
2. **Only one version says what it is.** The obstacle is called "Block (obstacle)", the
   task just "Block"; an axis is "Main attack", like the row that stands for both.
3. **Every row's picture is a generic line, area or shape**, so the two can't be told
   apart by eye.
4. **Some names are unclear on their own:** "Aviation" (an attack by helicopters), "Turn"
   (only an obstacle, which nothing says), "Brigade (BSA)" (its support area), and
   abbreviations in small letters ("Fire support area (fsa)").

## Proposed

1. **Two buttons in the row** instead of the grey words: *Block* `[Task]` `[Obstacle]`,
   *Main attack* `[Axis (wide)]` `[Direction (thin)]`. A click on one draws that version.
   A click on the row's picture draws the category's: the obstacle in *Obstacles*, the
   task in *Tasks*; elsewhere, the one you used last. Still one row and one star each.
2. **Each version named in full, the same way everywhere** (the list, the card, the
   tooltip, a printed legend): "Block (task)", "Block (obstacle)", "Main attack (axis of
   advance)", "Main attack (direction of attack)". The switch on the card stays.
3. **The graphic itself as the row's picture**, small, in its own colour (drawn by
   `graphicSvg`, as the printed legend already does), for all the graphics.
4. **The unclear names said in full:** "Aviation attack", "Turn (obstacle)", "Brigade
   support area (BSA)" and the like, abbreviations in capitals. In
   `scripts/make_symbol_catalog.py`, which makes the catalogue, so they stay when it's
   made again.

Only names and the picker change: items already drawn keep their code, and show the new
names. An item you named yourself keeps its name.

## Steps

1. The names (4, then 2), with a test that no two graphics share one.
2. The two buttons, and which version a category draws.
3. The pictures: drawn as rows come into view and kept, so the list opens as fast as now;
   the generic icon until then.

## To decide

- **Pictures for all the graphics (3), or only names and buttons?** Recommended: all.
  Most of the picker's rows look alike today.
