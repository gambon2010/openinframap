# My layers between computers without a central server (plan, 2026-11-22, revised and done 2026-12-30)

Asked (spec 10.105): today a layer is shared by the users of one installation. Wanted:
share a layer with someone else's computer, each with its own installation, no central
server. Done (2026-12-30): what was built differently is under *As built*.

**When it isn't needed:** two computers that can always reach each other. The second one
opens the first one's address and logs in: live sync does the rest. This plan is for
computers that must each go on working alone and catch up when they meet.

## What we have to build on

- `userdata.change`: every saved change, with the item before and after, never rewritten.
- Live sync (`events.py`, `news.py`, `bell.py`): a change written in the log by the backend
  reaches every open page by itself, merged there with what isn't sent yet. So whatever
  brings another installation's changes only has to write them in the log.
- Items' ids are random (UUID): the same item has the same id on every computer.
- `state/merge.ts`: what counts as a field, and how two sides' changes combine.

What's missing:

- **The merge is in the browser only.** The backend refuses a change made on an old
  version; it can't merge one. Two backends exchanging changes with no page open need it.
- **Versions and the log's numbers are each installation's own:** version 3 here isn't
  version 3 there, and nothing says that two changes are the same one.
- **Pictures** are kept apart from the items (`userdata.image`).
- **Accounts** are each installation's own: a layer needs an owner on both sides.

## How it works

**Each installation has an identity:** a random id, and (from step 2) a pair of keys, made
at first use in `data/local/installation/`, outside the database. An export restored elsewhere, or the app on a drive,
would otherwise be a second computer with the same name and the same numbers. The id is
renewed when the database is lost or replaced without its layers, since its numbers would
be given twice.

**Each change keeps where it was made** (installation and number there), here and wherever
it goes next. So a change arriving twice, or by a third computer, is known and skipped, and
three or more computers can pass changes on in any order. For each layer an installation
knows the last number it has from every other: that's what says what to send.

**Merging, in the backend** (`userdata/merge.py`), field by field with the same rules as
`merge.ts`, except that nobody is there to answer a question:

- different fields changed: both kept;
- the same field changed on both sides, neither knowing of the other: the later one wins,
  the same on every computer, and the item is **marked to check**, with both values and who
  wrote them; one click puts the other back. Nothing is lost, it's all in the history;
- deleted on one side, changed on the other: kept, and marked to check.

Asking instead, as between users today, would hold the exchange back, and two people could
answer differently on two computers. A clock that's wrong only matters for that last
choice; one ahead of ours is pointed out on arrival.

One file of cases, read by both test suites, checks that the two merges agree.

**A received layer** belongs to whoever accepts it, who shares it here as any other. Names
are shown with their installation ("Alex, on Laptop 2"), as nobody has an account on both.
Deleting it on one side stops the link there; it doesn't delete it for the others.
Its lock, folder and sharing stay each side's own.

**The history** shows when a change was made and when it was received; playback goes by
when it was received: what this computer knew at that moment. Situations stay where they
were made, at first.

**Pictures** go with the items that use them, once. Statuses and notes tied to a map
feature carry its shape, so they show even where that region isn't installed.

**A format number** is in every exchange: a computer with an older app says so, rather than
guess.

## Security

Positions on a lost USB stick must stay unreadable. Two installations are linked once, by
swapping a short text (id, public key, address), as a file or a QR code; both sides see the
same few words to compare aloud. Everything after is encrypted for the installations the
layer is shared with, and signed by the sender.

A key per installation, not one per layer: a layer's key, once given, can't be taken back
from one person and doesn't say who wrote what. With this, each link is view or modify, and
can be ended (what was already received stays there).

The keys and the encryption come from a maintained library, chosen when it's built, never
written here. The gate's certificate is no identity (made again when the address changes),
but the other's is checked against its key, as nobody signs them.

## Steps

Each can be used on its own; tests first; tried between two real installations (two
Compose projects on this computer).

1. **Groundwork, nothing to see** (done): the identity (`userdata/installation.py`), each
   change's origin (migration 010; the changes from before get an origin of their own), the
   backend's merge (`userdata/merge.py`), the shared cases (`state/merge-cases.json`).
2. **By file.** Link two installations; "Send to another installation" on a layer writes
   one file with what the other doesn't have yet (or everything); opening it there merges
   it. The file also says what its sender has, so the answer holds only what's new. Works by
   stick, mail or a radio's file transfer.
3. **By network.** A linked installation has an address: when the two can reach each other,
   each fetches the same content by itself, at once when something is saved (live sync's
   stream, between backends). One reachable side is enough. Its own path through the gate,
   closed to everything but a linked key. On the local network, or a VPN: WireGuard and
   Yggdrasil have no central server; Tailscale's accounts do.

Checks that matter most: three computers in a circle end up the same, whatever the order;
the same file twice changes nothing; a drive and the computer it was made from don't take
each other for themselves; an unknown or ended link reads and writes nothing; a layer's
open pages see what arrived without reloading.

## Not planned

- **A CRDT library** ([Automerge](https://automerge.org), [Yjs](https://yjs.dev)): merges
  in any order too, but the layers and their history would have to be rebuilt on it. The
  origins above give what's needed from it.
- **WebRTC in the browser:** needs a server to meet, and both pages open at once.
- **Cursor on Target** (ATAK): for exchanging positions with ATAK, part of the battle
  simulation, not whole layers with their history.
- **Accounts shared between installations.**

## Decided (2026-12-30)

- The same field changed on both sides: the later wins and is marked to check.
- Situations aren't sent with their layer at first: they rely on each computer's history.

## As built (2026-12-30)

- **An item is worked out again from all its known changes**, in the order they were made,
  each time one arrives, rather than merging two states: that's what makes any number of
  computers end up the same, whatever the order. "Made" is a clock that never goes back and
  is always after every change known (a hybrid logical clock). One more than a day ahead
  is refused.
- **Encrypted between two keys** (PyNaCl's `Box`), not signed apart: only the two of them
  can make or read a message, which is all that's needed here.
- **A code of 24 digits** to compare, not words: the same in every language.
- **No QR code:** nothing on a computer reads one. The text is pasted.
- **The gate's certificate isn't checked:** the messages are sealed end to end, so someone
  in between learns nothing and can change nothing.
- **A layer is chosen in its own sharing window**, by computer, beside the accounts; one
  file per computer holds all the layers shared with it.
- An item moved out of the shared layers is sent as gone, one moved in as new: what's in a
  layer that isn't shared never leaves.

Tried between two real installations on this computer: linked in the browser; a change
seen on the other within 0.1 s; the network cut, then back: caught up within 30 s;
both renaming one item while apart, then a file each way: the same on both, one mark to
check; a layer shared to view refused there; the link ended: nothing more goes. Three
computers in a circle end up the same over random runs (`test_exchange_sql.py`).
