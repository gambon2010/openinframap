# Situations and the history, reworked (plan, 2026-12-28)

Asked (spec 9.34): situations reworked so the history of all changes is kept (no deleting;
"a save makes one?"), and layers that can be hidden while going through the history. To be
looked at afresh now that changes are sent as they're made
([live-sync.md](./archive/live-sync.md)), without Save. **Not started.**

Two different times, kept apart:

- **when it was edited**: the history and situations, this plan: "what did our map say
  yesterday at noon?";
- **when it's there on the ground**: an item's own dates and the calendar button
  (spec 10.5, done): "what stands there on Tuesday?".

## Where it stands

The history itself is already safe: every change is a row of `userdata.change`, and nothing
in the code deletes one. A situation is only a name on one of those rows. What's wrong is
around it:

1. **A situation shows layers it doesn't cover.** It records the layers that were on the map
   when it was made, but showing it draws every layer of that time.
2. **A situation can be deleted for good**, by anyone who can see it, not only its author.
3. **No layer can be hidden in the past**: the history and situations draw all of them, those
   you've hidden too, and the history doesn't show the list.
4. **Without Save, steps are tiny.** One step per change was fine when a save grouped them;
   now moving a unit five times is five steps among thousands.
5. **It gets slow.** Opening the history downloads all of it, and each step replays it from
   the first change. Nothing today (216 changes), felt from some tens of thousands.
6. Situations are in a dropdown, the history behind a button: two ways into the same past.

## Proposed

### One bar for the past

The clock button opens the bar; situations are flags on it.

- **The slider goes by time**, not by number of changes; quiet hours are shortened, so a
  week of work doesn't hide between two empty nights.
- **Steps are pieces of work:** changes by one person, with less than two minutes between
  them, are one step ("Alex: 12 changes in Units"). ▾ opens it, change by change, as today.
- **Situations are flags** with their name; a click goes there. "Name this moment" makes
  one *anywhere* on the bar, not only now: you often know afterwards that 14:10 mattered.
- The dropdown in My layers' title goes; the banner "Viewing … read-only" stays.

### Layers hidden in the past

The list shows the layers of that time, read-only, each with its eye. It starts from what
you have hidden now (a situation: from its own layers) and what you hide there is for that
look only: your live map isn't touched.

### Nothing deleted

- A situation removed is only put aside: "Removed situations" at the end of the list brings
  it back. Renaming keeps who made it. Removing and renaming: its author, or an owner of one
  of its layers.
- **Bring back from the past:** right-click an item or a layer, "Put it back as it was here".
  It's made as new changes on top (undo works, the others see it), never by rewriting what
  happened since.

### "A save makes one?": no

There's no save any more, and a situation per change would only be the history again. Pieces
of work on the bar do that job without names to give; a situation stays a moment someone
chose to name. Publishing a draft is the one act that looks like a save: it's one step on
the bar by itself, as its changes arrive together.

### Fast enough

The layers are kept every 500 changes while replaying, so a step replays 500 at most; the
history is fetched once, then only what's new. The server needn't change for that. If it's
ever too long to download, the server can give the layers at a date: not built until
measured.

## Steps

Each is usable alone, tested and committed.

| # | | Size (lines, tests included) |
|---|---|---|
| 1 | The faults: a situation shows its own layers only; removed means put aside, by its author or an owner (migration 009: `removed_at`, `removed_by`) | ~200 |
| 2 | The list and its eyes in the past, history and situations alike | ~250 |
| 3 | Pieces of work as steps, the slider by time, kept layers for speed | ~400 |
| 4 | Situations as flags, "Name this moment" anywhere, the dropdown gone, removed ones brought back | ~350 |
| 5 | "Put it back as it was here" | ~200 |

**Tests:** the grouping and the slider's scale are pure functions; the rights on the test
database (`test_userdata_sql.py`); the bar on a real store with a fake server; then the real
app with two accounts.

## Left out, on purpose

- **Comparing two moments** (what changed between two situations, coloured on the map):
  wanted sooner or later, a plan of its own.
- **A history of settings that are only yours** (folders, order, hidden layers).

## To decide

1. **The dropdown goes**, situations being only on the bar? (Proposed: yes.)
2. **Who may remove or rename a situation:** its author and the owners of its layers
   (proposed), or everyone who sees it, as today, now that it can be brought back?
3. **"Put it back as it was here"** (step 5): wanted?
4. **Should a situation also keep the calendar's moment** (the items' dates), so "The plan at
   H+6" can be named too? Proposed: yes, if it was open when naming: one more column, ~60
   lines in step 4.
