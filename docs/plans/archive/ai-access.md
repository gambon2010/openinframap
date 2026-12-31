# AI models use the map (spec 10.145; plan, 2026-12-31)

Status: **done** (2026-12-31).

Asked: AI models get information from the map and its database, and make changes to things.
First users: the local AI (Qwen in Open WebUI, the other project) and Claude Code.

## How it works

An MCP server (the common way to give a model tools) **inside the map's backend**, at `/mcp`, with
the official Python package. Nothing more to start; it uses the same searches, rules and saves as
the app, so there is one way to do each thing.

**Each program connected has its own account and key** ("Open WebUI", "Claude Code"). Under the user's
menu, *AI access*: name it, tick what it may do (**read**, **change layers**, **delete items**: three
separate ticks, only the first on to begin with), get a key (shown once, stored hashed, removable). The key says which program is calling, not which model in it: the history
shows the program's name. Then the existing rules do the work:

- it sees and changes only the layers **shared with it**, to view or to modify, like anyone else;
- its new layers are shared with the person who made the key at once;
- everything it does carries its name in the history, and can be put back as it was;
- its changes appear live on the open map.

## The tools (few: each one's description costs the local model memory)

| Tool | What it does |
|---|---|
| `find` | search as the search box does: names, addresses, codes, "pharmacie près de Molsheim" |
| `around` | what is within a distance of a point or inside an area, by kind, nearest first, with counts |
| `details` | everything known of one thing: its card, its lines, its Wikidata number, its wiki article's title and language |
| `terrain` | a point's altitude, or whether two points see each other |
| `my_layers` | the layers shared with it, and a layer's items |
| `change_layers` | make a layer; add or change items (points, lines, areas, military symbols); delete some, if its key may |
| `show` | point at a place on the user's open map (the existing "point here") |

- Answers are short: 20 results at most, the total said, how to ask for the rest. Coordinates always
  come from the map, so the model has no reason to invent them.
- The wiki tools belong to the AI project; the article's title and language are the link between
  the two (agreed with that session). Radio range is added once it's finished.

## Limits on purpose

- **No free SQL**: one badly written question can hold up the database, and it would go around the
  layers' sharing. If counting questions ("how many 400 kV substations per département") turn out to be
  common, a read-only tool with a time limit is the next step.
- **It can't** delete a layer, share one, change accounts, or start downloads and rebuilds.
- At most 200 items changed in one call, all or nothing.
- **Text found on the map isn't orders.** OpenStreetMap names and notes are written by strangers and
  could try to direct a model. The limits above are what holds then: the worst it can do is
  change items in layers opened to it, which the history undoes.
- **Deleting needs two yeses:** the key's own tick, and the layer shared with it to modify. Checked by the
  backend, not left to the model.
- **Nothing is hidden:** people and companies' officers are found like the rest (decided 2026-12-31).
- What a model reads goes where the model runs: Qwen stays on this computer, **Claude's
  goes to Anthropic**. The key's screen says so.

## Steps

1. **Reading** (done 2026-12-31): the key (a migration of its own, `/mcp` opened only by a key), `find`, `around`, `details`,
   `terrain`. Tried from Claude Code, then from Open WebUI's container.
2. **Trying the local model** (done 2026-12-31): 20 questions with known answers, written first. **Stop and
   discuss** if fewer than 16 are right. **Qwen (`qwen4-35b-a3b`) had 16 right.** Its four misses came from the
   tools, each corrected: peaks sorted by name (now the highest first), a distance ignored when a town's name was
   given (now refused, saying why), the Seveso level not in the short answers, a height above ground
   taken for an altitude. Asked again, it had those four right too: 14 with a doubt, as it supposed how high the castle's
   ramparts stand. 5 to 60 seconds a question.
3. **Changing** (done 2026-12-31): `my_layers`, `change_layers`, `show`; tests that a view-only or unshared layer can't be
   touched, and that nothing is deleted without the tick.
4. **The *AI access* screen** (done 2026-12-31), with the line to paste into each program.
5. **Ten whole tasks** (done 2026-12-31), "put a marker on each 400 kV substation within 20 km of Strasbourg, in a new
   layer" and nine like it, with Qwen: all ten right in the end, but markers came with no name and made-up military
   symbols. The tool's fault: the model server has the fields written in the tool's order, the required ones first, so
   a name put before the point was lost. A new item's name, shape and points are required now: tried again, four
   of four right at the first change, 19 to 40 seconds each.

## Not checked yet

- Open WebUI (0.14.3) can send a fixed key, and limit a connection to chosen users and tools: read in
  its code by the AI project's session, not tried with a real server. (Its container does reach the backend.)

## Decided (2026-12-31)

A layer a program makes belongs to whoever added the program, who can share or delete it whatever becomes of the
program.

People and companies' officers aren't hidden; deleting is a permission of its own.
