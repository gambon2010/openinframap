# My layers live between users (plan, 2026-12-27)

Asked (spec 10.138): several people working on the same layers at once, without Save.
Built the same day, all six steps, with the choices proposed (see "Decided"); what came
out otherwise is under "As built". The present tense below is that of the plan.

## As built

- **An in-process bell, not `NOTIFY`** (`userdata/bell.py`): the backend is one process,
  and each connection looks anyway every 25 s.
- **No batch id:** a batch sent twice is refused as stale, merged with what the server has,
  and nothing is left of it. Same result, nothing to store.
- **The line "Put mine back" is for items, not layers:** a layer's name or colour is seen
  in the list.
- **A question waiting (the conflict window) holds back all sending**, not only that item's.
- **People are shown while they have My layers open**; gone at once when they close them or
  the page, else after 90 s without a word (a tab in the background speaks once a minute).
- **"Look here"** is in the map's right-click menu; out of view, a line offers to go there.
- **Two more faults found and fixed:** undoing a move to another layer once sent deleted the
  item on the server; a drag put back everything as it was when grabbed, someone's rename
  meanwhile included.
- Measured with two browsers on one computer: the other page asks for the change about
  20 ms after the mouse is released.

## What there is already

Half of it, since 2026-11-01 (`docs/plans/archive/sync.md`):

| | Today |
|---|---|
| Others' changes reach you | Yes, within about 2 seconds of **their Save** (the backend looks every 2 s, Server-Sent Events) |
| Your changes reach others | Only when you press **Save** |
| Both changed the same item | Merged field by field (position, name, each detail, each part of the symbol) |
| Both changed the same field | A window asks; Save waits until it's settled |
| Offline | Unsaved changes stay in the browser (IndexedDB); what was missed is caught up |
| Who may see or change | Owner, modify, view, checked by the backend on each change |
| Who else is there, what they're working on | Nothing |

So the work is: **send by itself, faster, without getting in the way, and show who's
there.** The log, versions, merge and access rules stay.

## What you'd see

- **You move a unit; the others see it move at once** (the aim: under half a second). A change is sent when
  it's finished: the mouse released, a field left, an item placed. Not each letter, nor the
  path of a drag.
- **No Save button.** In its place, a word: *Saved*, *Sending…*, or *Offline: 3 changes
  waiting*.
- **Draft**, a switch beside it: your changes stay yours until **Publish** (or **Discard**).
  For preparing something before showing it. It's today's Save, kept for when you want it.
- **Who's here:** the initials of the others with My layers open, each a colour. What
  someone has selected is outlined in their colour with their name, so two people don't take
  the same unit without knowing. It's only a sign: nothing is locked.
- **Undo** takes back your own last change, never someone else's, and still works after
  they've changed other things.

## Two at once on the same field

The last one sent wins, field by field, as in Figma: the server puts changes in order, and
two people changing different fields of one item both keep theirs. The one whose value was
replaced sees it change, with a line: "Alex also moved *2nd Company*", and **Put mine
back**.

A window for each would be wrong here: live, both see the item move and simply talk or move
it again. The window stays for changes that **waited** (offline or a draft) more than 10
seconds: you couldn't see theirs when you made yours, so replacing it silently would undo
work nobody looked at.

Deleted by one while the other changed it: deleted, with the same line, and **Put it back**.

## Faults found while planning (to fix first)

Checked with throwaway tests, both failing today:

1. **An edit made while a Save is on its way is lost.** `Store.save()` empties the whole
   list of unsaved changes once the server answers, those added since included. The gap is
   short (the time of one request), but sending after every edit would hit it all day.
2. **Undo is emptied when someone else's change arrives** while you have an unsaved one
   (`history.reset()` in `bringUpToDate`), even if they changed another item.

And one read in the code, not reproduced:

3. **Two saves at the same moment can hide one from the others.** A change's number is given
   before its save is finished; the page asks for "everything after the last number seen",
   so a lower number finishing later is never announced. Rare with a Save button, not with
   everyone sending.

## How

### Sending (browser, `state/`)

- `sender.ts` (new): sends a finished change at once, one batch at a time; what's added while
  one is on its way goes in the next. No answer: tries again, waiting longer each time up to
  30 s, and at once when the connection is back.
- The unsaved changes become two lists: **on their way** and **waiting**. Only the first is
  dropped when the server answers. That's fault 1.
- **A change refused for good** (access taken away, layer deleted) is set aside, not sent
  for ever: a notice offers to copy it into a layer of yours. Without this, one refused
  change would block all the next ones, as a save is all or nothing.
- **The same batch sent twice** (the answer was lost on the way): each batch has an id, the
  server answers "done already" instead of logging it twice.
- Undo keeps steps by item and field (`changes.ts` `restoring` does that for saved ones):
  others' changes no longer empty it. That's fault 2.
- An imported file stays one batch and one undo.

### Telling the others (backend, `userdata/`)

- PostgreSQL's own `NOTIFY` when a save is finished, instead of looking every 2 s: one
  connection listens for all the open pages. It only says "something new"; what's new is
  still read from the change log, so nothing is lost if one is missed, and a look every 30 s
  stays as a net.
- Saves take turns (a transaction lock) so numbers come out in order: fault 3. A save takes
  milliseconds.
- **Only what changed is sent.** Today each update makes every page fetch all layers again:
  fine at 78 items, not with a 5,000-item import and an edit a second. New `GET
  /userdata/changes?since=<number>`: the items and layers changed since, as they are now;
  all of them again only when access changes or after a long absence.

### Who's here (backend `userdata/presence.py`, browser `services/presence.ts`)

- The page tells the server what it has selected (a small POST, when it changes, and every
  20 s); the others hear it through the connection they already have. In memory only, never
  logged; gone 45 s after the last sign.
- You only see people on layers you can both see, and never a selection in a layer that
  isn't shared with you.

### History

- Every edit is one line of the log, as now, with who and when: playback is unchanged. A
  save row then holds one edit instead of a batch, so the log's lines don't grow, only its
  save rows (a few dozen bytes each).
- "Save or discard first" goes from the history and the situations, except in draft: what's
  waiting is sent, then they open.
- Situations stay named moments. Their rework (9.34) isn't part of this.

## Why not a CRDT (Yjs, Automerge)

They merge without a server in the middle. Here there's always one, and it must check who
may change what and log who did it, which a CRDT document leaves to us to add around it. It
would replace the store, the log, the history and the access checks to gain what we have:
field by field merging. Figma chose the same as this plan for the same reason. Server-Sent
Events are kept too: the browser reconnects by itself, the gate passes them, and nothing
here needs a WebSocket (sending is an ordinary request).

It stays open for computers without a common server: that's
`docs/plans/archive/peer-to-peer-layers.md`, whose bundles are this log.

## Steps

Each is usable alone, tested and committed.

| # | | Size (lines, tests included) |
|---|---|---|
| 1 | The three faults: two lists, undo kept, saves in turn | ~250 |
| 2 | Only what changed is fetched; `NOTIFY` instead of looking every 2 s | ~300 |
| 3 | Sending by itself, the state word, Draft with Publish and Discard, refused changes set aside | ~450 |
| 4 | Last one wins, the line with "Put mine back"; the window for what waited | ~250 |
| 5 | Who's here, what they've selected | ~400 |
| 6 | If wanted: **"Look here"**, a ping on the others' maps where you point | ~120 |

After 1 and 2 Save is still there and safer, updates quicker: a place to stop. 3 without 4
would open the window too often: they go out together.

**Tests:** the store with two people on a fake server (orders of arrival, answers lost,
offline and back, access taken away while sending), as `store.test.ts` does; the backend's
with two connections saving at once; then the real app with two browsers logged in as two
accounts, timing a move from one to the other.

## Limits, on purpose

- A drag is seen when it's released, not on the way.
- Two tabs of yours, both offline, closed before reconnecting: the last one's waiting
  changes are kept, the other's lost (they share the browser's storage; the same today).
- A picture needs the server: it can't be added offline (the same today).
- The page itself must have been opened while connected.

## Decided

1. **No Save, with a Draft switch** (as proposed), not Save as the normal way with
   live as the switch.
2. **Last one wins with "Put mine back"** (as proposed), not the window every time.
3. **Who sees that you're there:** everyone who shares a layer with you; no setting to
   hide it.
4. **"Look here"** (step 6): yes, last.
