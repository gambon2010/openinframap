# How the fork is put together

The fork runs Open Infrastructure Map locally, and offline, for a chosen region. It
adds its own layers, My layers (your own layers on the map), satellite imagery and
the scripts that build everything. Upstream won't take its changes, so it keeps them
out of upstream's files.

This page is the map of the code and how to extend it. What changed and why, step
by step, is in `HISTORY.md`; every upstream file the fork changes, in `FORK_CHANGES.md`. Requirements are in `SPECIFICATIONS.md`, and plans
are in `plans/`.

## The rule that shapes everything: stay out of upstream's files

New code goes in fork-only places:

- **Frontend:** `web/src/fork/`.
- **Backend:** `web-backend/src/fork/`.
- **Tiles:** `tegola/layers.fork.yml`.
- **Docker:** `docker-compose.override.yml`.
- **Strings:** `web/src/fork/locales/en.json`.
- **Build:** `scripts/`, plus `schema/fork/*.sql` for the fork's own SQL (upstream's stay in `schema/`).

Upstream files only get one-line hooks, all listed in `FORK_CHANGES.md` ("Fork
structure", "Merging from upstream"). Upstream imports only three fork files:
`fork/index.ts`, `fork/types.ts` and `fork/config.ts`.

## Frontend: `web/src/fork/`

```
index.ts, types.ts, config.ts   the module registry and hooks, the types, the URLs
core/      no UI, imported by anything: i18n.ts (t()), changes.ts (Changes: what a store
           shown on screen extends), mgrs.ts (grid references),
           geo.ts (metres per pixel, degrees/radians), math.ts (clamp), colour.ts
           (hex colours), tile-zooms.ts (vector tiles show half a zoom early: where
           hand-overs between layers go), tiles-with-data.ts (the map's own shapes only in the
           tiles that have some: empty overlays cost three quarters of the drawing),
           map-style.ts (geometry-type filters; clickableArea and hitLine:
           areas clickable inside, thin lines easy to click; hasStyle and onEachStyle:
           what's added to the map's style, now and on each new one; not MapLibre's
           isStyleLoaded, false whenever tiles load), opening-hours.ts (OpenStreetMap's
           opening hours read: open now, until when, the week; french-regions.ts: whose
           holidays), load-once.ts (something fetched
           when first needed and kept, asked again after a failure), storage.ts (this
           browser's storage, read and written safely), retry.ts (how long to wait
           before asking a server again), author.ts, map-data.ts,
           buildings.ts (the background map's buildings: their layer, a building's
           pieces joined across tiles), earth.ts (distances, bearings, circles and
           great circles on the Earth, Turf's; distances and bearings written for
           people; geo.ts's distance and area are Turf's too), elected.ts (what
           an elected official is, by the register's file; a list's share of the
           votes),
           join-lines.ts (a line joined from its tiles' pieces), whole-shape.ts (a
           street, road, railway or river whole, asked of the backend),
           last-click.ts, batches.ts (many requests, a few at a time),
           north.ts (true, magnetic and grid north; magnetic declination, magvar),
           terrain.ts (the terrain's map sources)
ui/        shared building blocks you see: dock (right), left column, details
           panel, highlight, panels (panel.tsx), windows (modal.tsx), settings (the gear),
           map buttons (map-button.tsx: print, Settings, account),
           the tooltip, the right-click menu (context-menu.tsx: contextMenuHandlers),
           fade.ts (data layers fading in and out as their entry is ticked),
           line icons (icons.tsx: the eye, the map's buttons), chips on or off
           (chip.tsx), a button copying a text (copy-button.tsx), a form's rows and controls (form.tsx), the key's checkboxes
           and its rows on prints (key/; counted-groups.ts: a group's count of the
           kinds the key shows), a building's floors (floor-chips.tsx);
           react/: where React meets the page (below)
services/  shared state and registries, nothing drawn: live updates (live.ts:
           opened again when the browser gave up), whose account it is (account.ts),
           the Data layers' entries followed from code (layer-entries.ts),
           who has the map (map-mode.ts: measuring, drawing),
           what a printed map's legend lists (legend.ts), the background map's
           background: the map's colours or imagery, chosen with the satellite
           button (background.ts),
           the 3D view on or off (view3d.ts), the ground's height at a point
           (elevation.ts), your measuring preferences: the north bearings are
           from, range rings' distances (measure-prefs.ts), whether debug info is
           shown (debug-mode.ts: switched by the debug module, read by others),
           what one module asks of another (requests.ts: open a result's card, search
           the companies and people, make a layer)
modules/   one folder per feature, each a ForkModule, listed in MODULES:
  details      a clicked feature's details in the left panel
  grid         where a power line goes, tower numbers
  extra        data from outside OSM
  landmarks    peaks and passes, tall towers, amateur radio repeaters (layers.ts: the
               signs and what shows from where; card.tsx)
  shops        shops, restaurants, services, hotels, leisure: a sign per trade in its
               family's colour (shops.constants.ts), open-now.ts (only those open now)
  depots       depots and warehouses by what they're used for (words.ts: the uses, what
               says so, what one may store; card.tsx)
  sites        critical sites; petroleum.tsx: Oil & Natural Gas's facilities in their
               look (areas in the fuel colour, an icon from tegola's
               petroleum_facility, their key row); parts.ts: a military base's
               parts (buildings, points, zones; their titles, a base's count)
  search       search descriptions (places.ts: streets, waters, communes...; the map
               fitted to a picked one's extent), recent searches (recent.ts), the
               "In view" chip (in-view.tsx), Settings → Search (settings.tsx: how far
               "near" reaches), Photon
  directory    companies and people (the briefcase button): state.ts the search (its
               filters, what it found), filters.ts what a filter's value is written as,
               the panel (panel.tsx; all-filters.tsx, company-filters.tsx,
               person-filters.tsx, rows.tsx, picker.tsx), the list (list.tsx,
               result-text.ts), the map (layers.ts, clicks.ts), the chip
  coordinates  the cursor's position and MGRS, the ground's height and slope (ground.ts),
               the declination and distance and bearing from the last click
               (readings.ts); MGRS in search, and Lambert-93 and UTM coordinates
               (grids.ts, proj4)
  print        the map as a PDF with a legend (services/legend.ts: modules add to it)
  background   the satellite button (top right): the map or imagery
  satellite    the imagery (tells services/background.ts what there is)
  roads        roads, railways, trams and metro, the fork's own (the map's hidden,
               but its railways, trams, while their entry is unticked over the map), the same at
               each zoom over the map and imagery: light over the map, bold once their
               Data layers entry is ticked, only the ticked ones over imagery (index.ts); layers.ts roads, borders and the order;
               rail-layers.ts railways by rank, narrow-gauge and tourist ones by kind (an
               entry of their own, the same rules), trams and metro by kind (a plain line
               zoomed out); lane-layers.ts from zoom 12 LOOM's lanes, each line in its
               lane and colour (source "transit"); lane-highlight.ts a clicked line
               highlighted whole, with its stops (cleared with ui/highlight.ts's);
               whole-road.tsx a clicked street, road or railway whole (what's asked for
               it, its length); popup.tsx its title ("A35 – Autoroute
               des Cigognes", "Tram B"); builder.ts how a layer is made, values by look
               and background; key.tsx the kinds as key rows under each entry
               (sidings and depots hidden at first); street names white over imagery
  buildings    building outlines (every one from zoom 15, the big ones from 12), a layer
               to switch on (clickable: details, copy); look.ts: roofs and shadows over
               imagery, raised to their height in the 3D view; parts.ts: the buildings
               mapped with parts (their parts raised instead)
  indoor       buildings' interiors (Tegola's indoor map): what has a floor plan
               tinted (underground places dashed, clickable), a building's floors as
               chips in its details (floors.ts: the floor shown per building, the
               filters) and what's inside by floor (inside.ts), the floor's cover,
               rooms, walls, stairs (style.ts); its layers start with
               core/buildings.ts's INTERIOR_PREFIX, so the Buildings entry shows and
               hides them
  terrain      hill shading from the terrain's elevations and the backend's contour
               lines (contours.ts; key.ts: a tick box per part), Data layers →
               Terrain; placement.ts: the shading under the background map's roads,
               or over imagery (the lines go on top); contour-highlight.ts: a clicked
               line lit as far as the map shows it, contour-card.tsx; details.tsx: a clicked thing's
               height (services/elevation.ts, shared with the coordinates box)
  view3d       the 3D button: the map tilted, tilting and turning allowed, the relief
               and a sky (core/terrain.ts: the terrain's sources), buildings on, and
               the hill shading over the map
  map-sources  background tiles and Photon (Settings)
  handovers    upstream's layers handing over at a whole zoom moved to the tile switch
               (core/tile-zooms.ts; handovers.test.ts checks the whole style)
  debug        Settings → Debug: a box of the map's state (zoom, scale, tiles, what is
               under the pointer), and a clicked feature's layer, source and every
               property at the end of its details ("Debug info")
  layout       no header; the dock, About in the credits, the search box top left
  account      who is logged in and Log out (a map button), Settings → Accounts (admins)
  userlayers   My layers (below)
locales/en.json   the fork's English strings
```

Folder rules, checked by `fork/structure.test.ts`:

- a module imports `core/`, `ui/`, `services/`, the root files and its own files,
  never another module;
- `ui/` imports only `core/`, `services/` and the root files;
- `services/` imports only `core/` and the root files (never `ui/`);
- `core/` imports nothing else of the fork.

When two modules need to talk, the shared piece goes in `services/` as a small
registry (shared state: who has the map, the selection), or in `ui/` when it's
something on screen (the details panel's extras, the left column).
Examples:
- `addDetailsExtra`: the grid adds where a power line goes to its details;
- `addSettingsSection`;
- `leftColumn.add`;
- the details panel's `onShow`: a selected circuit closes with its substation.

**The screen:** no header. The right-hand dock (`ui/dock.tsx`) holds Data layers
(upstream's layer list and key in one panel, `ui/data-layers.tsx`: each entry's tick
box calls the layer switcher, its key sections fold under it) and My layers, one
open at a time (`dockPanel`; the panel is on the page only while open). A clicked feature's details
open in the left panel (`modules/details/`, through the `forkPopup.open` hook; a
picked company's card: `company.tsx`, its "People" from the
backend's `/company/{siren}/officers`, a company running it opening its own card; an
elected official's, opened from a council: `elected.tsx`, their mandates from `/elected/person/{number}`; a
town's, commune's or postcode's council under its card: `council.tsx`, from
`/elected/council`, a member's name opening their card)
(`ui/left-column.tsx` orders the left column). Settings,
print and your account are buttons at the bottom of the top-right column
(`ui/map-button.tsx`); About this map is in the credits. Upstream's Background layer
group (OpenStreetMap) stays commented out in `src/openinframap.ts`: re-enabling it
breaks saved links whose layer list has no `A`. URLs come from `config.ts` (`VITE_*`
variables; `throughGate` sends local services through the gate). Search
(`src/search/`) combines coordinates, the backend (`search_feature`; picking a result
pins it in the details panel, the layers left as they are) and an optional Photon server (`VITE_PHOTON_URL` / Settings),
same-name results within ~5 km merged.

**React:** everything the fork shows is a React component (`.tsx`); upstream's own
interface (its search box, popup and key) stays in redom, its library.
`structure.test.ts` refuses redom, HTML written as text and elements made by hand in
the fork (a short list of exceptions, each with its reason: canvases, a download
link). The map's drawing and the data's logic are plain TypeScript, without React.
- The page isn't one React app but small ones, each drawn at its place by
  `ui/react/mount.tsx`: `slotIn(parent, node)` in an element of the page,
  `mapControl(node, look)` as one of the map's controls, `elementOf(node)` where
  upstream's code wants an element, `<PlainElement>` for an element of upstream's
  inside React.
- What several of them show (the open panel, My layers' items) is a store: a class
  extending `Changes` (`core/changes.ts`) that calls `notify()`; a component follows
  it with `useChanges(store)`. State only one component needs is its `useState`.
- What's asked from the backend: `useLoaded(load, asked)`. A field whose value counts
  once given (Enter, leaving it), not at each key: `useCommitted`.
- A panel or window is on the page only while open: no `visible` class to switch.
- A card that can't be changed is in a `<fieldset disabled>`.

**Styles:** panels share `ui/panel.css` (build them with `<Panel>`). Anything
chosen, switched on or selected (a chip, an option, a tool, a list row; not the
map's icon buttons, whose open panel gets a dark ring) gets the class `oim-on`: a highlighted background
(`--oim-on-background`), its border and text unchanged. Don't give a module its own
`.active` or `.selected` look. A row's actions go in a right-click menu
(`contextMenuHandlers`, which also opens with the Menu key / Shift+F10), not in buttons
on the row; preferences go in Settings (`addSettingsSection`), not in panels. Tooltips: give the element a `title`; `ui/tooltip.tsx`
shows it as the page's own tooltip (never the browser's), for every title on the
page, upstream's included. Questions and messages: `ui/ask.tsx` (`askToConfirm`,
`askForText`, `tell`), a window in the middle of the screen, never the browser's
`confirm`, `prompt` or `alert`. A module's label-only layers (`labelLayers`) aren't
clicked: a click opens what's under them. Keyboard shortcuts: a module lists its own
(`shortcuts`), ? shows them all (`ui/shortcuts.tsx`); a new key goes in that list.

**Types and constants:** a file's types go in `X.types.ts` and its constants and
tables in `X.constants.ts`, next to it (`render.ts`, `render.types.ts`,
`render.constants.ts`; in a folder: `types.ts`, `constants.ts`), so the main file
holds the logic. Small files with a type or two keep them. A constant that's
worked out from the file's own functions stays with them. Helpers more than one
place needs (distances, storage, clamping) go in `core/`, never copied.

**Strings:** write `t('module.key', 'English text', values)` from `core/i18n.ts`.
Values are never HTML-escaped, because React puts text on the page as text. `npm run fork-strings` adds new keys to `en.json`, and a test fails if
one is missing.

### Companies and people: `modules/directory/`, backend `directory/`

A search is its filters, written as the address's parameters: the same filters are the
same search, for everyone, and nothing is stored.

- `filters.py` reads and checks them; `query.py` (companies) and `people_query.py` (those
  running companies, the elected officials) make one SQL query of them, values always
  bound, giving numbers only: which one, where, when, how large.
- `found.py` runs it (asyncpg's binary COPY) into NumPy arrays sorted by place
  (`places.py`), 24 bytes a result; `kept.py` keeps the latest, 600 MB together.
- Everything else reads the arrays: `/directory/found` (the count, its départements, how
  many have no place), `/directory/tiles/...` (`tiles.py`: circles with their count, each
  place on its own from zoom 15), `/directory/page` and `/directory/file` (`pages.py`,
  `people_pages.py`: the names, read for the lines asked only).
- `/directory/person/{number}` is a person's card, `/directory/areas` and
  `/directory/choices` what the filters offer.
- A person is drawn at the company asked for, else their main one (open first, newest); at
  home, at their town's town hall. An elected official: their town hall; a deputy, a
  senator or a departmental councillor, the middle of their département.
- Limits: 30 seconds, 16 million results. The joins are shared between processes, in the
  shared memory `docker-compose.override.yml` gives the database (`shm_size`).

### My layers: `modules/userlayers/`

```
model/   what items are: model.ts (Change, UserLayer...), sidc.ts (symbol codes),
         fields.ts (descriptive fields), units.ts (the units a detail is given in),
         labels.ts, the symbol catalogue, status.ts (a feature's status: what it's
         about, which layer's is shown, the lines a pylon's affects), period.ts (when an item
         is there: its own dates), history.ts (the changes as pieces of work, and along the
         slider), situations.ts
state/   store.ts (the Store the UI uses: the changes one can make) on synced.ts (yours
         and the server's together: saved, on their way, waiting) and:
           changes.ts    pure: applying changes, steps, revertFields, differences
           undo.ts       undo / redo, of what was sent too
           merge.ts      field-by-field merge (yours, theirs, the base)
           same.ts       are two values the same, once kept by the server?
           reconcile.ts  your unsent changes brought onto the server's layers (yoursOn:
                         them on the layers they started from)
           settle.ts     a conflict: the last one sent wins, or it waited: asked
           replaced.ts   what of yours someone just replaced ("Put mine back")
           local.ts      what's kept in the browser (unsent changes: IndexedDB)
           personal.ts   yours only, per account (folders, hidden, draw into, favourites,
                         the measuring preferences: keepMeasurePrefs)
           transport.ts  loading, what's new since, sending
           sender.ts     sends by itself, or keeps a draft; tries again when offline
           presence.ts   who else is there, what they've selected, where they point
           view.ts       store.view: live (at a moment, if one is chosen), or the past
                         (a step of the history, a situation), with what's hidden there;
                         store.shown is what the map and the list draw;
                         canEdit(layer) is the one "may this be changed now?"
           playback.ts   the saved history: the layers after any change, kept every
                         500; history-words.ts what a change or a piece of work was
           put-back.ts   pure: the changes that make an item or a layer what it was
           api.ts        the backend
           computers.ts  the linked computers; to-check.ts, what two of them changed at once
         fake-server.ts, for the tests of several people
kinds/   the kinds of item, one file each (symbol, graphic, image, marker,
         drawing, building, measure, copy, status); types.ts says what a kind defines, index.ts lists them
         and has kindOf(properties)
map/     render.ts (the Renderer: when layers are drawn, selection, handles; how
         their sources and map layers are added, stacked and removed in
         render-layers.ts; the measurements' features in render-measures.ts, with the lines of sight's answers; the
         graphics' in render-graphics.ts; drafts.ts what the tools draw before
         anything is put down: renderer.drafts; icon-frames.ts where the items' images
         are on screen: outlines, the resize handle), overlay-layers.ts (the
         selection's, the others', drafts' and ghost's map layers), others.ts (what the
         others have selected), layers.ts (the map
         style layers, as functions), geometry.ts (pure: control points, moving,
         boxes), symbols.ts (drawing the images), icons.ts (adding them to the
         map, by the kinds' prefixes), tools.ts (what a click does: wires the
         map's events; its parts in tools/: drawing, dragging, resize, copy,
         pick-things (the status tool), drag-box (their Shift + drag), selection, sharing tools.types.ts's
         ToolsContext), interactions.ts (hover, right-click, copy / paste),
         scale.ts (a layer's symbols to scale: their size by zoom, the dots),
         item-menu.tsx (an item's right-click menu, the map's and the list's),
         map-feature.ts (a map feature clicked: may it be copied, have a status; its
         whole shape, a pylon's lines), status-layers.ts (statuses drawn, their
         switch being the Data layers panel's), status-badge.ts (their signs),
         note-layers.ts, note-badge.ts (the notes, the same way),
         legend.ts
graphics/ tactical graphics: graphics.ts (the C5ISR renderer: codes, points,
         squaring), labels.ts (plain labels, English/French), variants.ts (two
         versions of one graphic), svg.ts (drawn small, for the picker and
         the legend)
io/      files: formats.ts (GeoJSON, KML, GPX), files.ts (choose, download)
radio/   radios: where they're heard (see Radio range)
measure/ measurements, pure: ticks.ts (marks along a distance), features.ts
         (labels, marks); the Earth's geometry and the norths are core's (earth.ts,
         north.ts), the preferences a service (measure-prefs.ts): the coordinates
         box uses them too; sight.ts (a line of sight: the backend's answer, asked
         once, its stretches on the map), sight-verdict.ts (its answer in words),
         sight-chart.tsx (its profile chart), sight-panel.tsx (the split screen:
         following its line), sight-panel-content.tsx (what it shows beside the
         chart: the settings, the note, the debug numbers), sight-debug.ts (the answer checked against itself, shown
         with debug on)
ui/      workspace.tsx (opens, keyboard, wiring) and its components: toolbar,
         sidebar, inspector (the card), timeline.ts (looking at the past: which step, what's
         hidden) and its timeline-bar.tsx, situations.tsx (making, renaming, putting aside),
         put-back.ts (its menus), moment.tsx (the items' dates), toast,
         preferences.tsx (My layers' part of Settings); editor/ (the card:
         index.tsx builds it from sections.tsx, choices.tsx a military item's
         dropdowns, identity-choice.tsx a unit's identity, detail-controls.tsx a detail's
         amount, date or rating; bulk.tsx the card of several items),
         outliner/ (the list: outliner.ts what it keeps, tree.ts what it shows (pure),
         actions.ts what it asks the workspace; index.tsx, rows/ item, layer, folder;
         menus.tsx, editing.ts, name-field.tsx, drag.ts, footer.tsx; filter.ts,
         order.ts), palette.tsx (the picker; graphic-picture.tsx,
         symbol-picture.tsx its pictures), toolbox.ts (the tool chosen),
         toolbar.tsx (the tools in groups) and
         tool-icons.tsx (its icons, drawn as ui/icons.tsx's), identity-icons.tsx (identities as their frames), unit-marks.tsx (a unit's echelon and marks);
         status-details.tsx (the status section in a feature's details), status-picks.tsx
         (the status tool's card: several things at once), status-set.ts (what both do:
         statuses made, changed, taken off), status-rows.tsx (what both show), status-line.tsx
         (a power line's: its marked pylons), note-row.tsx (a feature's note,
         in that section), status-form.tsx (the states and rows, the
         card's too);
         sending.tsx (the state word, the draft's buttons), people.tsx (who's there),
         computers.tsx, linked-computer.tsx (the other computers' window), sharing.tsx (a
         layer's: the accounts, shared-computers.tsx), to-check.tsx (two computers' changes);
         pings.tsx ("Look here"), replaced-notices.tsx, lost.ts (what can't be saved where
         it is);
         userlayers.css lists the CSS files in order (order matters)
```

Every edit is a `Change`. It's applied at once, kept in the browser and sent by itself
(`sender.ts`), one batch at a time; in a draft, when published. A batch carries the version
of each thing it started from: someone else saved it since, and nothing is taken; the page
fetches what's new, merges field by field and sends again. The backend logs each change,
that log is the history, and its numbers say what a page is missing
(`/userdata/changes?since=`). Live work: `plans/archive/live-sync.md`; users and sharing:
`plans/archive/sync.md` (`state/view.ts` `canEdit`, the backend's `userdata/users.py`).

## Backend: `web-backend/src/fork/`

Starlette (entry point `src.main:app`), SQLAlchemy async with asyncpg
(`DATABASE_URL` with the `postgresql+asyncpg://` scheme; `pool_pre_ping`, so it
survives database rebuilds). The fork's routes are put ahead of upstream's (the
fork's search replaces upstream's at the same URL), behind a login check (`auth/`:
every route but logging in needs a session):

- `auth/`: accounts, sessions, the login page, `LoginMiddleware`; `programs.py`, the AI programs' keys
  (each an account that can't log in; its key opens `/mcp` and nothing else);
- `about.py` and `templates/` (the about page, replacing upstream's: built on its
  `_base.html` layout);
- `search/` (the search box: `connection.py`: the connection's settings and the 15 s limit;
  `matching.py`, one file per kind of result (`pois.py`:
  points of interest from `search_poi`, nearest first; `streets.py`: streets, waters,
  bridges, tunnels, peaks from `search_place_more`, nearest first, with their extent;
  `communes.py`: communes by INSEE code and postcode, neighbourhoods by name, code and
  short codes, from the extra data; `companies.py`: companies' establishments by
  SIRET, SIREN or words (full-text, nearest first), closed ones on request;
  `sheets.py`:
  IGN's 1:25 000 sheets by number or title, with the outline the highlight draws;
  `airports.py`: airports by ICAO or IATA code, from the sites' tags; `markers.py`: distance markers, exits, kilometre points and level crossings by
  number; `ids.py`: OpenStreetMap and Wikidata ids; `units.py`: the Army's units;
  `addresses.py`: addresses (the BAN's), a number
  and its street, the nearest streets first; `radio.py`: the ANFR's radio sites by support or
  station number; `nearby.py`: a kind near a place (points of interest, sites, radio
  sites by service), read from the query, searched apart), `results.py` (the one
  shape of a result, `feature_result`), `ranking.py`; "in view": the searches ranked by
  importance look only inside the bounds the frontend sends (`matching.within`), the
  nearest-first ones have those in view first, and every result's point is checked;
  its name indexes, btree and `pg_trgm`, are made by upstream's `create_indexes.py`
  plus `indexes.py`: keep them in step with `search/`);
- `circuits.py` (names for unnamed circuits, replacing upstream's circuit API);
- `grid/` (`line.py`: where a line goes; `tower.py`: a tower's numbers, the lines it carries), `line_trace/` (following a
  line), `grid_check.py` (lines ending at nothing, a command), `tower_numbers/`
  (towers numbered along their lines, a build step), `building_numbers/` (buildings
  numbered per neighbourhood or commune, "STR-NEU-12": made with the background map
  at build, `tools/basemap/src` (Java, `BuildingNumbers.java` with `Serpentine` the
  order and `Slivers`; `CutToArea`, the sea and the land cut to the area as they're read; hooked into Protomaps' profile by `basemap.patch`, tested while
  the image builds, CI's `basemap` job), the areas exported from
  `extra.numbering_area` by `offline_maps/basemap.py`; `tiles.py` reads them from the
  background map's zoom 15 tiles for a building's card; nothing stored (migration
  007 dropped the old register); the search finds them, `search/buildings.py`), `indoor/` (buildings' interiors: `link.py`, each piece's
  building on the background map, underground places, each floor plan's floors, a
  build step, `python -m src.fork.indoor`; `/indoor/building/{id}`, its floors and
  what's inside: the interiors' named points and `osm_object`'s points of interest
  in its outline, the same left out as the search's, `poi.sql`; `/plan`, its floor
  plan for My layers' copy to keep), `place_facts.py` (a place's card: the tanks inside a plant, the register's entries about it), `poi_card.py` (what a shop's or service's card shows, for the search and "What's inside"), `official_facts.py` (the same card: what the official lists say, phones and hours merged with their sources), `company.py` (a company's card: its officers,
  `/company/{siren}/officers`, a company running it with its head office as the
  search finds it), `directory/` (companies and people filtered, below), `people.py` (how
  a person is written, their number), `elected.py` (elected officials' cards: a commune's council at a
  point, `/elected/council`, and a person's mandates, `/elected/person/{number}`, the
  number `extra.elected_number`, so only the year of birth leaves the database),
  `database.py`
  (the database the build steps use);
- `map_data.py` (a map feature's full geometry: from its table, or Agence ORE's
  lines joined from their tiles), `extra_lines.py` (Agence ORE's lines and pipes at
  `/extra/lines`, from `fr-agence-ore.pmtiles`);
- `pmtiles_files.py` (the PMTiles files served from `data/map/offline-maps/`: a file open,
  its index cached, `Archive`; the files of one kind in the folder, opened again when
  they change, `ArchiveFolder`: the background maps, the trams' lanes, the terrain,
  the imagery; Protomaps' `pmtiles` package decodes them); `tile_answers.py` (how a
  tile request is answered, for all of them: revalidated by an ETag from the files,
  204 where there's nothing, gzipped tiles sent as they are); `kept_answers.py` (how
  long a browser keeps the other answers: five minutes);
- `imagery.py` (the satellite imagery: its list, `/imagery`, the `imagery.json`
  the scripts write; each file's tiles, `/satellite/<file>/{z}/{x}/{y}.<format>`);
- `background/` (serving: the background map's tiles, `/background/{z}/{x}/{y}.mvt`:
  each from the first `data/map/offline-maps/<area>.pmtiles` that has it, so several areas
  show together, and from the world map where a tile reaches past the area (a map made
  here has nothing there), enlarged past its last zoom (`enlarged.py`); at zooms 6 to 15 with the area's `<area>.zoomed-out.pmtiles` tile
  appended, its roads replacing the background map's (`mvt.py`: a tile's layers,
  undecoded); the trams' and metros' lanes at `/background/transit` (`transit.py`);
  `buildings.py`, a building's whole outline from the zoom 15 tiles,
  `/background/building/{id}`, for copies; `whole.py`, a street, road, railway or river
  whole by its name or number and a place on it, `/background/whole`, with its length
  (`ground_length.py`: carriageways and tracks side by side counted once));
- `background_build/` (made once after a download, not served: run by
  scripts/offline_maps/ in the backend's image, `python -m
  src.fork.background_build.<module>`): `zoomed_out.py`, from the zoom 15 tiles, the
  buildings big enough to see at zooms 12 to 14 (`zoomed_buildings.py`), the roads at
  zooms 8 to 13 with what Protomaps drops there, tunnel marks, small roads, paths
  (`zoomed_roads.py`; drawn as Planetiler draws them; in tiles across the area's edge
  the background map's own roads beyond it, `beyond_area.py`; for a map made here, everything past
  its region from the world map, enlarged, in the tiles its edge goes through, `neighbours.py`; airports' stand
  lead-ins left out at zooms 14 and 15, `stand_lead_ins.py`, from
  `<area>.taxiways.osm.pbf`), and the railways at zooms 6 to 15, ranked from
  `<area>.railways.osm.pbf` (`zoomed_railways.py`; close tracks as one zoomed out,
  `close_lines.py`); the trams' and metros' lanes, LOOM's (tools/loom, run by
  scripts/offline_maps/transit.py): its input, a graph per network, the lines from the
  routes (`loom_input.py`, `transit_lines.py`), its tiles packed into
  `<area>.transit.pmtiles` with tunnels marked (`loom_tiles.py`) and each line's stops
  (`line_stops.py`); `tiles.py` their tile geometry);
- `ai/`, the map for AI models (`docs/plans/archive/ai-access.md`): an MCP server at `/mcp`, run with the app.
  `server.py` (its tools, as a model is told of them; an answer has 15 seconds), `kinds.py` (what can be looked
  for, by the words people use), `areas.py` (around a point, a commune, a département), `things.py` (what's
  there), `layers.py` (the user's layers, through the same rules, saves and history as the browser's),
  `refusal.py` (what can't be done, said so that the model can ask again rightly);
- `terrain/` (the terrain's elevation tiles, `/terrain/{z}/{x}/{y}.webp`: each from the
  first `data/map/offline-maps/<area>.terrain.pmtiles` that has it, `files.py`;
  `elevations.py`, the one reader of heights: Terrarium tiles decoded, a tile's
  heights with its neighbours' edges, a point's height (`/terrain/elevation`, the
  coordinates box: also its slope, Horn's method); `sight.py`, the line of sight
  between two points (`/terrain/sight`, as GDAL's viewshed; what stands on the
  ground from the background map's tiles, `obstacles.py`: buildings, woods, their
  heights as asked where the map gives none; only where the terrain is bare ground,
  `bare_ground.py`: France, its outline from `countries.country_eez`); `contours.py`, contour lines as vector tiles,
  `/terrain/contours/{z}/{x}/{y}.mvt`, traced as tiles are asked for (smoothed with
  SciPy, military maps' intervals), kept in memory; `contour_marks.py`, what a line
  is: index, intermediate, supplementary on level ground, depression and its
  downhill side; docs/plans/archive/terrain.md);
- `wikidata_offline.py` (popups from the offline Wikidata cache, by wrapping
  upstream's functions: upstream's files stay untouched; with the features' pages in the wiki files
  kept here, as `scripts/wiki_pages.py` found them: `services/wiki.ts` opens them on the Kiwix server) and `paths.py` (where the
  data is: `data/map/` mounted read-only in the container, the offline maps and the
  Wikidata cache; the same folders as `scripts/data_folders.py`);
- `userdata/`, My layers:
  - `schema.py` and `migrations/` (numbered, run once each: `userdata.schema_version`);
  - `changes.py` (applying and logging, no HTTP; saves take turns, so the log's numbers
    come out in order);
  - `installation.py` (this installation's identity, its id, name and key, in
    `data/local/installation/`: outside the database, made again when that is lost; each
    change keeps where it was made and its number there) and `merge.py` (merging two
    installations' changes; the same cases check it and the browser's `state/merge.ts`);
  - `exchange/`, layers between computers (`docs/plans/archive/peer-to-peer-layers.md`):
    `fold.py` (an item, from all its known changes in the order they were made: computers
    that know the same changes have the same item), `made.py`, `log.py` (the changes as
    sent, and the last held from each computer), `links.py` (who, which layers, to view or
    change), `sealed.py` (encryption, the link's text and code), `outgoing.py`,
    `incoming.py`, `messages.py` (making a message, taking one in; the same by file and by
    network), `to_check.py`, `computers.py` (the browser's requests), `network.py`
    (`/peer/exchange`, and the loops that call the others, started with the app);
  - `news.py` (what changed since a change of the log), `events.py` (each open page's
    connection, Server-Sent Events), `bell.py` (wakes them; in the process: there's one),
    `presence.py` (who's there, in memory);
  - `layers.py`, `situations.py` (put aside, never deleted), `images.py`;
  - `users.py`, where `current_user()` is the one place login and access control
    will go.

The backend runs in Docker from its image (`web-backend/Dockerfile`; Compose starts
`/app/.venv/bin/uvicorn` directly, so `uv run` doesn't sync at startup), with
`data/map/images`, `data/map/wikidata_json` and `data/map/offline-maps` mounted: after changing
it, run `docker compose up -d --build backend`.

## Data and build: `scripts/`, `schema/`, `imposm/`, `tegola/`

OSM extract → osmium filter (`scripts/osm_filter.py`, made from the imposm mapping)
→ imposm (`imposm/*.py`: upstream's mappings, untouched) → PostGIS; and the same
extract → the fork's objects (`scripts/osm_objects.py` into `osm_object`: sites,
places, named buildings, interiors, points of interest; what makes each:
`osm_object_kinds.py`; the groups of pieces, `type=site` and `type=building`
relations: `osm_groups.py`; and from the same read the search's named streets,
waters, bridges, peaks, passes and natural features, a piece each, into
`osm_named_way`: `osm_named_ways.py`; its distance markers, railway kilometre points,
level crossings, motorway exits and coded aerodromes into `osm_numbered_point`, and
the numbered main roads and railways into `osm_ref_way`: `osm_markers.py`) → the SQL steps (`osm_site`, `osm_place`... views of it)
→ Tegola (vector tiles) → the frontend. Changing the mapping changes the osmium
filter and the schema fingerprint builds and exports carry.

- **The build's steps, in order:** region menu → download to `data/sources/osm/` → osmium
  filter → `docker compose down -v` → imposm import → `views`, `distances`, `stats`,
  `osm-objects` → the fork's OpenStreetMap objects (`load_osm_objects`), the altitudes
  of peaks mapped without one (`read_peak_heights`, from the terrain) → `places`,
  `sites` (from a temp copy of `osm_site`, indexed: through the view it ran for over
  20 minutes), `grid` (the power grid network), `tower-numbers` + `number_towers`,
  `indoor` → search indexes → buildings' interiors (`import_indoor`)
  → extra data, `extra`, `depot-uses`, `depot-findings`, `depots`, `smaller-depots`, `search`, `poi-families`, `poi`, `search-places`, `search-markers`,
  `military-units`, `landmarks` → EEZ →
  `local-stats` (a fast per-country stats snapshot) → `oim_build_info` → Tegola →
  the offline maps queued in the menu (a background map: made from the area's
  OpenStreetMap extract by Planetiler with Protomaps' profile, `offline_maps/basemap.py`
  and the `basemap` image, `tools/basemap`; the world downloaded from Protomaps;
  then its buildings, roads and railways
  zoomed out (the railways and taxiways cut from the region's OpenStreetMap extract:
  `offline_maps/osm_extract.py`, `railways.py`, `taxiways.py`), and its terrain
  (`offline_maps/terrain.py`: the outline cut out of Mapterhorn's terrain tiles to
  zoom 13, into `<area>.terrain.pmtiles`, its sea then flattened with the background
  map's land, the backend's `background_build/terrain_sea.py`; `offline-maps.py
  terrain-sea --area AREA` for a terrain downloaded before; docs/plans/archive/terrain.md);
  `select_basemap` points `VITE_BASEMAP_URL` at the backend's `/background`). Every
  question comes before the first long step.
- **SQL (`schema/`):** upstream's: `dev-init.sql` / `prod-init.sql` (once, when the
  database is created: extensions, roles), `functions.sql` (before `views.sql`),
  `views.sql` (what Tegola queries), `stats.sql`, `jobs/` (upstream's production
  job). The fork's, in `schema/fork/`: `distances.sql` (real metres:
  `oim_units`, `oim_max_stretch`, `oim_ground_area`), `places.sql`, `site-rules.sql`
  (`military_name_rule`: what a military site's name says it is, a row per language
  and kind), `site-overrides.sql` (`site_override`: kinds set by hand, by OSM id and
  name (none for an unnamed one), with why; it joins five lists: `site-overrides-named.sql`,
  `site-overrides-unnamed.sql`, in use, and `site-overrides-closed.sql`, closed, `site-overrides-not-military.sql`, and `site-overrides-likely.sql`, a kind only likely: shown as a note on an "other military area"; a kind set there holds whatever is around or inside the site), `site-kinds.sql` (what a site is: `site_kind`, `military_kind`, `site_category`, `site_importance`; reads the rules; what a tank holds: `oim_tank_content`), `site-plants.sql` (`site_plant`, the plants the infrastructure layers draw, and `site_plant_piece`, the tanks and silos inside them, left to their cards), `sites.sql` (`site_feature`, the sites the map shows; reads the overrides), `site-parts.sql` (`site_made_base`, bases made for buildings of one kind standing together with none mapped, their parts widened and joined, named after the place the works' names share (`oim_work_place`), and for unnamed plots sharing a Wikipedia article, named after it; `site_military`, every military site; `site_part`, a military base's parts: building, own kind or zone; `site_part_count`, a base's parts counted, and the radio towers inside a site; `site_tile`, what the tiles read), `site-points.sql` (`site_points`, grouped zoomed out, leaving out a base's building and zone parts below zoom 15), `site-records.sql` (`site_record`, which place each entry of the register of classified installations is about; after the depots), `official-checked.sql` (what was settled by hand of the official lists' entries), `official-ties.sql` (`official_tie`: which OpenStreetMap object each entry of FINESS and of the fuel stations' list is about, the surest clue first), `official-sites.sql` (`official_sign`: each entry tied, new, or in doubt; changes `site_feature`, whose first state it keeps in `site_before_official`), `grid.sql` (`grid_node` / `grid_edge`, used by
  `/grid/line`, the tower numbers and the grid check), `tower-numbers.sql`, `osm-objects.sql`
  (`osm_object`, empty until `osm_objects.py` fills it, and its views:
  `osm_building_name`), `indoor.sql`
  (`osm_indoor`, `indoor_building`, empty until `import-indoor.sh`), `extra.sql` (the `extra`
  schema), `search.sql` (`search_feature`, rebuilt after extra data changes),
  `poi-families.sql` (the family each kind of shop or service is drawn in),
  `poi.sql` (points of interest: `oim_poi_what`, `oim_poi_left_out` shared with "What's
  inside", `poi_kind_word` the French and English words of the commonest kinds,
  `search_poi`), `search-places.sql` (`search_place_more`: `osm_named_way`'s pieces
  grouped into streets, rivers, bridges, tunnels, natural features, with peaks and
  passes, each placed in its commune, and `search_town_hall`: each commune's town hall
  from OpenStreetMap, picked by `oim_town_hall_rank`, with its name's key
  `oim_commune_key`; made again after the communes change; each result's whole shape in
  `search_place_shape`),
  `search-markers.sql` (`search_marker`: `osm_numbered_point`'s points, each with its
  road or line, its own or the nearest `osm_ref_way`, its number as a value and its
  commune), `military-units.sql` (`military_unit`, the Army's units and garrisons,
  and `search_unit`, each at its garrison's site where that's certain), `landmarks.sql`
  (`landmark`: peaks, each from the zoom where it's the highest around, passes, and what
  stands 50 m or more, OpenStreetMap's and the ANFR's as one; made again after the
  ANFR's data changes), `depot-uses.sql` (`depot_activity`: what a company's activity says
  its depot is for; `depot_finding`, filled by `depot-findings.sql`: what was found by hand,
  with the sentence that says so), `depots.sql` (`depot`: each large warehouse with its use,
  the first of what was found, a factory's activity, the approved food sites, the activity;
  made again after the registers it reads change) and `smaller-depots.sql` (the depots the
  register leaves out: a wholesaler or warehousing company in a large building, and the
  approved cold stores),
  `eez.sql`, `local-stats.sql`. My layers' schema is the backend's numbered
  migrations (`userdata/migrations/`).
- **Tegola (`tegola/`):** `config.toml` is generated from `tegola.yml`, `layers.yml`
  (upstream's) and `layers.fork.yml` (`generate_tegola_config.py`), inside its image
  when it's built (`tegola/Dockerfile`); never edit it.
  Tegola caches tiles in its container: recreated after the data is replaced, then the zoomed-out tiles that take seconds are made
  ahead (`lib/tiles.sh`, 30 s for France).

- **`build-region.sh`:** at the top, "what the build will do": every variable the
  steps share, with what it means (choices are `yes` / `no` / `ask`). The steps
  are one function each: the questions in `build/questions.sh` (their menus'
  helpers in `build/question-helpers.sh`), the rest in `build/steps.sh`; the last
  lines run them in order, all the questions first. A step does what its name says. A step must
  not end with a test that can be false: under `set -e` that stops the build
  silently, and a test checks for it.
- **`lib/common.sh`:** the paths. It sources the helpers in `lib/*.sh` by theme:
  - `ui`: titles (`banner`, `done_banner`), messages, questions (`ask_yes_no`,
    `choose_number` for every numbered menu), `room_for` (disk space), timed steps
    (`run_with_timer`, which can show progress and stop a hung command), `duration`;
  - `python`: `scripts_python`, Python with the scripts' packages
    (`scripts/pyproject.toml`: mercantile, pmtiles, filelock, httpx, psycopg2; dev:
    pytest, mypy), in the environment uv makes and keeps up to date (`scripts/.venv`);
    every script runs the fork's Python through it (offline-maps.py, extra_data.py,
    fetch_images.py, the build's helpers);
  - `net`: **every download** goes through `download` (curl) or `safely` (another
    downloading command): tried again, waits up to 15 minutes for a lost connection,
    stops a download that hangs, ends with status 75 ("run again") when the
    connection doesn't come back, 76 at once when only that server stops answering
    while the internet works (an anti-bot block). Never call curl for a download
    directly;
  - `json`: `json_get` (bash only: `run.sh`'s computers may have no Python),
    `json_write` (manifests);
  - `docker`: **every Docker call**: `up_services` (start services, images rebuilt
    first, offline the ones there), `compose_run` (a one-off container of a service),
    `backend_python` (the backend's image, for build steps written in Python),
    `remove_superseded_images` (after each build: this project's images it replaced,
    found by Compose's project label, and the build cache beyond `BUILD_CACHE_KEPT`).
    The Python scripts' one is `offline_maps/docker.py` (`run` an image, `run_service`,
    `remove_superseded_images` likewise;
    `as_root` for images whose programs only run as root, the files given back);
  - `db`: `SCHEMA_FILES`, the SQL steps in order, by name (`schema_file`: upstream's
    in `schema/`, the fork's in `schema/fork/`), `run_schema` (with each step's
    label), `schema_hash` (the fingerprint exports carry), and what building and
    importing share: `fresh_database` (My layers, the accounts and extra data kept),
    `put_back_my_layers`, `restart_map_services`;
  - `tiles`: `restart_tile_server` (Tegola made again, its slow zoomed-out tiles made
    ahead), `make_slow_tiles`;
  - `restore`: `restore_export`, an export into a fresh database, and which one it was
    (`restored_export`, noted last: absent after a restore stopped halfway);
  - `images`: the Docker images saved beside the exports (`save_images`, only when they
    changed; `load_images`);
  - `drive`: `run.sh`'s steps (sourced by it only);
  - `data-folders`, `eez`, `extra`, `userdata`, `exports`, `app`, `basemap` (`select_basemap`: the
    frontend pointed at the backend's background map), `geofabrik` (the index, region lookups,
    extracts), `offline-maps` (the imagery list, the menu during a build).
- **`data_folders.py`:** where the scripts keep their data, for the Python ones
  (`lib/common.sh` for the shell; the backend's `paths.py`; a test checks the three
  agree): `data/map/` (what the app needs: `offline-maps/`, `images/`,
  `wikidata_json/`, `exports/`), `data/local/` (this installation's own: `gate/`,
  `userdata/`, `installation/`, `checks/`, `logs/`), `data/sources/` (what the map is made from:
  `osm/`, `extra/`, `basemap/`, `building-heights/`, `eez/`; never deleted without asking),
  `data/cache/` (made here from the sources, or an archive being unpacked: can go any time),
  `data/installers/` (below). `lib/data-folders.sh` writes each one's rule in it, and sorts an
  older installation's `data/downloads/` into them.
- **`fetch_installers.py`** and **`installers/`:** installers kept for computers
  without the internet, in `data/installers/`: Docker's packages for each supported
  Ubuntu, Debian, Fedora and RHEL (also Rocky, Alma, CentOS Stream) on Intel/AMD and
  ARM, its standalone programs and systemd units for any other Linux
  (`docker_linux.py`), WSL, its Ubuntu and what Docker needs in it for Windows (`windows.py`), Node.js,
  uv, uv's Python builds (in the layout of uv's `UV_PYTHON_INSTALL_MIRROR`) and
  7-Zip for Linux and Windows (`dev_tools.py`); `found.py` reads the sites'
  listings (a changed layout stops with a message, `NotFound`); `cli.py` downloads
  what's missing (`netsafe.fetch_file`, resumable) and writes `manifest.json`
  (addresses, sizes, checksums), `README.txt` (`readme.py`: which file for which
  computer) and `install-docker.sh` (copied from here: the newest of the distribution's
  packages, else or if they fail the standalone programs; `DRY_RUN=1` for its tests). The setup scripts
  point there when a tool is missing (`point_to_installers`, `require_docker`).
- **`netsafe.py`:** the same for the Python downloads (satellite imagery, extra
  data, the Wikidata cache): `safely(call, url)`, `fetch(url)`, `fetch_file(url, path)`,
  `fetch_ftp_file(url, path, login)` and `list_ftp_folder(url, login)` (an FTP server
  with a login, INPI's: `ftplib`, resumed with REST), `run_until_connected(main)`. Same settings (`NET_WAIT_SECONDS`,
  `NET_CHECK_EVERY`).
- **`offline-maps.py`** is the command line for `offline_maps/`, the offline maps
  into `data/map/offline-maps/`: Blue Marble for the world, Sentinel-2 10 m for an area
  or the world, aerial photos by country (France's as IGN's BD ORTHO files, one
  département at a time, never IGN's tile server, which blocks bulk downloads) as
  `<area>.sat-*.pmtiles`, background maps as `<area>.pmtiles`. Its menu is
  `offline-maps.sh` (for the region built, no rebuild; `build-region.sh` opens it
  with `--queue-only` and downloads the queue after the build); the imagery list
  (`data/map/offline-maps/imagery.json`: every imagery file, its zooms, bounds and
  credit) is written whenever the menu reads the folder again and by
  `select_satellite` (`start.sh`); the backend serves it (`/imagery`) and the map
  reads it when it opens (no restart). The package:
  - `sources/`: one file per source (`SOURCE`, fields in `source.py`): Blue
    Marble, Sentinel-2, the aerial photos by country, the background map; read into
    `SOURCES`, credits;
  - `tiles.py`, `estimate.py`, `download.py` (tiles into MBTiles, through
    `netsafe`), `gdal.py`, `docker.py` (every Docker call);
  - `bdortho/`: France's photos as IGN's files, one département at a time: the
    command, IGN's listing (`service.py`), the archive (`archive.py`), the web tiles
    (`tiles.py`), the menu's units (`units.py`) (`departements.py`: their codes, names, areas, bounds and regions);
  - `inventory.py`: what's in `data/map/offline-maps/` (`inventory.json`, made from the
    files), stopped jobs, `settings.json`, the one-download lock;
  - `coverage.py`: what's worth offering (zooms another source takes over, areas
    inside areas, what could be freed);
  - `maps.py`: the offline maps menu (`offline-maps.py maps`), its screens through
    `ui.py`; `offers.py`: what each source offers and the downloads it makes (the background
    maps', zoomed-out layers' and terrain's in `map_offers.py`);
    `jobs.py`: a download and the queue (Resume);
  - `regions.py` (Geofabrik's index), `aerial.py` (tile-server photos),
    `pmtiles.py` (a file's header), `extract.py` (background maps);
  - `cli.py`: one command per download, `maps`, `tiers` / `summary` (what the map
    is told about the imagery).
- **`osm_objects.py`:** the fork's own OpenStreetMap objects, each once, into
  `osm_object` (named buildings, interiors' pieces, named points of interest, places,
  critical sites; `is` says which), from the region's whole extract (osmium,
  `offline_maps/osm_extract.py`'s `run_osmium`: the named objects and the interiors',
  places' and sites' keys, then those with a key the fork uses; the sites' and
  places' rules: `osm_object_kinds.py`), loaded by `osm_objects_load.py`; run by the build, its rows kept beside the
  extract for the next build (`stamps.py`: reused when made from the same extract
  and code).
- **Reuse between builds:** `stamps.py` (Python) and `lib/stamps.sh` (shell): a
  step's inputs (the data files' size and date, the code's contents) stamped beside
  its result, the result reused when they're the same: the osmium filter, the fork's
  objects' rows, the interiors (`import_indoor`), the background map
  (`offline_maps/basemap.py`); Agence ORE's check (`extradata/checked.py`). Builds
  record `import_hash` (imposm's mapping, the loaders' code: `LOADER_CODE`) and
  `mapping_hash` (the mapping alone).
- **`rebuild-sql.sh`:** the build's SQL steps again on the database built (then the
  search's indexes, tower numbers, Tegola, the export); refused when its
  `import_hash` isn't the current one. `--sites`: the critical sites' steps
  (`SITE_SCHEMA_FILES`) and those reading them (search, points of interest, army
  units) only; refused when another step's SQL changed (`schema_hash_without_sites`).
  `--objects`: what the loaders read from the extract first, after a change in them;
  refused when the mapping changed.
- **`site_photos.py`:** sites' aerial photos, to check them by hand (the lists in
  `data/local/checks/`): each site's outline and those around it over the most
  detailed offline imagery covering it (`offline_maps/inventory.py`'s list, Pillow
  to draw), into `data/local/checks/photos/`, with numbered contact sheets of 16.
- **`indoor.py`** (with `import-indoor.sh`, which then runs the backend's
  `src/fork/indoor`): buildings' interiors from `osm_object`'s pieces into
  `osm_indoor`; things with a floor kept where they touch an interior or stand in a
  building.
- **`extra_data.py`** is the command line for `extradata/`: `base.py`, one file per
  source (`communes.py`: France's communes and their short codes, with
  `postcodes.py`: their postcodes from La Poste, and `neighbourhoods.py`: the larger
  communes' neighbourhoods from INSEE's IRIS, for building numbers and the search;
  `ign_sheets.py`: IGN's 1:25 000 sheets from the SCAN 25's mosaic graph (Géoplateforme
  WFS), each sheet's tiles joined in `extra.map_sheet`; `sirene.py`: France's companies' establishments from INSEE's SIRENE (three Parquet
  files joined by DuckDB into one COPY) in `extra.company`, the activities' labels and
  levels in `extra.activity`, the legal forms in `extra.legal_form`, the départements in
  `extra.departement`; `inpi_rne.py`: the companies' officers from INPI's national
  business register (RNE: one 15 GB zip of JSON files on INPI's FTP server, its login in
  `data/local/inpi-login.txt`; `inpi_rne_read.py` reads each file from the zip in
  parallel, keeping only the current mandates): the people each once in `extra.person` (month and year of birth, home town; one
  person is the mandates whose personal fields are all the same, capitals aside, the
  town's name only without a commune code or postcode; their number made from those, so
  it's the same after another import), linked to the
  companies they run by `extra.company_officer` (a person's mandate, or a company's;
  `inpi_rne_load.py` loads both; sole traders too, role "EI", those INSEE publishes the
  name of), each person with where their main company is and how many they have
  (`people.py`, run again when the companies are imported), the roles' labels in `extra.officer_role`; the annual
  accounts' stock downloaded beside it, not imported; `elected.py`: France's elected
  officials from the Ministry of the Interior's register (Répertoire national des
  élus: a CSV file per kind of mandate, their addresses read from data.gouv.fr's
  listing; `KINDS` says which columns place each kind, the mayors' file left out as
  the municipal councillors' repeats it) in `extra.elected_mandate`, the region's
  départements' and those with no place in France (MEPs, the French abroad's), the
  municipal and community councillors with their list in the 2026 election
  (`elected_lists.py`: the candidates' and results' files, joined by commune and names
  as the mandates are loaded) and its political label (`extra.political_label`),
  found by the backend's `directory/`; `ban.py`: France's addresses from the Base Adresse Nationale, each street once in
  `extra.address_street` and its numbers in `extra.address`, for the search;
  `anfr.py`: the ANFR's radio sites, a row per support in `extra.radio_site` with its
  stations, services, systems and operators, drawn by Tegola's `extra_radio_site` and
  `modules/extra/radio.ts`; `ref_repeaters.py`: the REF's amateur repeaters and beacons
  (one web page), a row per place in `extra.repeater_site`, drawn by Tegola's
  `extra_repeater` and `modules/landmarks`; `agence_ore.py` with `agence_ore_tiles.py`: its lines and pipes
  kept out of the database, compressed per dataset in
  `data/local/extra/agence-ore/`, made into `fr-agence-ore.pmtiles` by
  tippecanoe, `tools/tippecanoe`; `agence_ore_biomethane.py`: its biomethane
  injection points into `extra.facility`; `depots.py`: the ICPE register's large
  warehouses with their volume (`warehouses.py`, `extra.warehouse`) and the approved food
  sites (`extra.food_site`); `scripts/depot_documents.py` downloads the warehouses' public
  documents and keeps their text, `scripts/depot_sentences.py` picks the sentences that name
  goods or a tenant, to be read by hand; `scripts/osm_large_buildings.py`: OpenStreetMap's
  large buildings, for the smaller depots), and `SOURCES`.
- **Exports** (`export-db.sh`, `import-db.sh`) carry the database: a `pg_dump` of
  the `public`, `countries`, `stats`, `extra` and `userdata` schemas and a manifest.
  The restore skips what a fresh database already has (PostGIS, `spatial_ref_sys`,
  `functions.sql`'s functions) but keeps `views.sql`'s (Tegola needs them). An
  export that's out of date is redone by `build-region.sh` and `start.sh`.
- **The app on a drive:** `prepare-drive.sh` copies the code (`git archive`), `data/map/`
  and `data/installers/` with `rsync` (symbolic links as files, no owners: exFAT).
  **`run.sh`** (project's root; bash and Docker only) runs it there: Docker, the images,
  the database when `restored_export` isn't the drive's, the services. It adds
  `docker-compose.drive.yml` (images never built or pulled, only the gate's port, a Kiwix
  server when the wiki files are there, no
  SELinux labels) under its own Compose project (`openinframap-drive`), with
  `BUILD_IMAGES=0` and `OIM_LOCAL_DIR` on the computer: the drive is only read.
  **`run-on-windows.bat`** → `windows/run.ps1` (WSL and an Ubuntu of its own put there,
  the drive mounted in it, kept awake while the window is open) → `windows/in-wsl.sh` →
  `run.sh`. Tests: `test_drive.py`, `test_windows.py` (needs PowerShell).
- **`launch.sh`, `start.sh`:** start everything, the frontend in a new terminal
  window (`open_in_terminal`). **`fetch_images.py`:** the offline Wikidata cache
  (entity JSON, Commons thumbnails) in `data/`. **`wiki_pages.py`:** which features have a page in
  the wiki files kept here, and a photo for those without one. **`gem_wiki.py`:** GEM's wiki as such a file.

## The gate: `gate/`

nginx, the one way in (https on 8800, every request needs a logged-in session:
`nginx.conf` asks the backend's `/auth/check`); its certificate made on first start
(`10-certificate.sh`, kept in `data/local/gate/`). Its `Dockerfile` builds the
frontend into the image (a `node:26` stage runs `npm ci` and `vite build` on
`web/`, without `web/.env`: the page finds every service from its own address), so
a computer running it needs no Node.js. On Compose's network: port 8800 published, the services
reached by name through Docker's DNS (`resolve`: found again when a container is
recreated). The export builds and saves it.

Development opens Vite's dev server (http://localhost:5173, this computer only),
which passes the gate's paths to the same services (`web/vite.config.ts`);
`scripts/tests/test_one_source.py` checks the two lists of paths, and the ports,
agree, and that every fork route's first path segment is in them.

The built page would install upstream's service worker, which answers page visits
without the gate (the login page included) and keeps old builds: the gate answers
`/registerSW.js` with nothing and `/sw.js` with `service-worker/sw.js`, a worker that
removes itself from any browser that has one (`scripts/tests/test_gate.py`).

## Recipes

**A map layer from OSM** (e.g. airports):
1. Say what makes an object one: a value of `osm_object`'s `is`
   (`scripts/osm_objects.py`'s `what_it_is`, its keys in `osm_object_kinds.py` and in
   the cut's expressions), then a view of `osm_object` (like `osm_site`). Not
   `imposm/`: upstream's, kept as it is for merges.
2. SQL views in a `schema/fork/*.sql`. A new file goes in `SCHEMA_FILES` and
   `SCHEMA_LABELS` (`lib/db.sh`) and in a `run_schema` line of `build-region.sh`.
3. The tile layer in `tegola/layers.fork.yml`, then rebuild Tegola (`up_services --force-recreate tegola`).
4. A module in `fork/modules/<name>/`: its `layers()` (style),
   `switcherGroups()`, `key()`, popup rules. Add it to `MODULES`.
5. Strings: `npm run fork-strings`. Searchable by name: `schema/fork/search.sql`.
6. Rebuild the region. `consistency.test.ts` fails if a tile layer isn't drawn, or a
   layer can't be switched off.

**Data from outside OSM:**
1. Write a `Source` class in a new file in `scripts/extradata/`, plus a line in
   `SOURCES`.
2. Add its tables or views in `schema/fork/extra.sql`, and draw it in `modules/extra/`.

**A country's aerial photos:**
1. Add a file in `offline_maps/sources/` (copy one of the same kind, e.g.
   `lu_geoportail.py` for a tile server, `be_wallonia.py` for a WMS): its `SOURCE`
   with the URL, region, metres per pixel, last zoom, credit.
   `tests/test_sources.py` checks it.
2. Check that it answers tile requests and allows offline copies.

The credit reaches the map by itself (the imagery list).

**Something clickable on the map:** an area clickable anywhere inside, or a thin line
easy to hit: `clickableArea` / `hitLine` in `core/map-style.ts` (their `<id>_hit`
layer is what clicks find). A colour that changes over satellite imagery:
`followBackground` (`services/background.ts`).

**A panel on the left:** `leftColumn.add(<Panel… />, order)` from `ui/left-column.tsx`.
Pick an order between the existing ones (`LEFT_ORDER`). To show details, use
`leftColumn.details.show(content, onClose)`.

**A change to the My layers schema:** a new file in
`web-backend/src/fork/userdata/migrations/`, numbered after the last
(`003_what_it_does.sql`), never an edit of one already run: databases that ran it
won't run it again. The backend runs it on the next request; a database restored
from an older export catches up the same way.

**A setting:** `addSettingsSection({ content, order })` from
`ui/settings.tsx`.

**A panel in the right dock:** a component drawing a `<Panel>` (`ui/panel.tsx`) and
`dockPanel(map, button, Component)` (`ui/dock.tsx`).

**A kind of item in My layers** (e.g. a checkpoint):
1. A file in `modules/userlayers/kinds/` exporting an `ItemKind` (`kinds/types.ts`):
   its names (`noun`, `what`), how it's drawn (`drawn: 'standard'` draws points as
   its `icon` and lines and areas in its colour), its icon images (`images`: a
   prefix and how one is drawn), its list thumbnail, and what the card offers
   (`sized`, `coloured`, `lineWidth`, `military`), whether it can be dragged
   (`movable`) and its filter chips.
2. Add it to `KINDS` in `kinds/index.ts` and its id to `FeatureProps.kind`
   (`model/model.ts`).
3. A way to make one: a tool in `ui/toolbar.tsx` (`{ mode: 'place', properties: {
   kind: '...' } }` for a point), or a file import (`io/formats.ts` reads the kind
   back by itself).
4. Its English name: `npm run fork-strings`. `kinds/kinds.test.ts` checks the
   registry (unique ids and image prefixes, an icon only with images).

**A tool that takes the map over** (clicks, right-click, keys, the cursor):
`mapMode.enter({ name, cursor?, doubleClickZoom?, click?, dblclick?, contextmenu?,
mousemove?, keydown?, exit? })` from `services/map-mode.ts`, and `mapMode.leave(name)`
when done. Escape and other tools end it: tidy up in `exit`. Meanwhile clicks on
map features don't open their details. Example: My layers' tools
(`modules/userlayers/map/tools.ts`, `setTool`).

**A backend route:** a module in `web-backend/src/fork/`, with its routes added in
`fork/__init__.py`; a path starting with a new segment added to the gate's paths
(`gate/nginx.conf`) and the dev server's (`web/vite.config.ts`). For My layers, check
rights through `userdata/users.py`.

## Tests

| Where | Command |
|---|---|
| `web/src/fork/**/*.test.ts`, `.test.tsx` (components: Testing Library) | `cd web && npm run test:fork` |
| `web-backend/tests/fork/` | `cd web-backend && uv run pytest` |
| `scripts/tests/` | `uv run --project scripts pytest scripts/tests` |

The script tests run the setup scripts in a sandbox with fake Docker and network.
Add `OIM_TEST_REAL_BUILD=1` to build, export and import Luxembourg for real, in a
separate Docker project. The sites' SQL (`test_sites_sql.py`) runs on the project's
database server, in a throwaway database of made-up sites (skipped without one, as in
CI): how Postgres reads it, which string tests can't see. Tests cover the fork's code where there's logic to get
wrong, not upstream's.

## Radio range

`web-backend/src/fork/radio/`: how far a radio is heard (`docs/plans/archive/signal-propagation.md`).
`formula.py` calls the native library made by `native/build.sh` (`losses.cpp` with crc-covlib's
ITU-R P.1812, at a fixed version): compiled in a separate stage of the backend's Dockerfile, and
by hand to run its tests here. `ground.py` is the terrain as one grid; `clutter.py` the trees
and buildings on the same pixels, through the line of sight's reader (`terrain/obstacles.py`),
one small file per terrain tile in `data/map/radio/<version of the background map>/`, made by
several processes. `directions.py` samples both along 720 directions, `reach.py` gives the
margin of signal along each, `picture.py` draws it, `computations.py` runs one at a time and
keeps the answers, `routes.py` answers the map. `walls.py` and `reflections.py` add what tall
buildings send on; `link.py` is the signal at one point, for the line of sight.

The map's side is `userlayers/radio/`: a radio is an item of My layers (`kinds/radio.tsx`) that
keeps its settings only (`settings.ts`, whose limits a test compares with the backend's).
`reaches.ts` asks for each reach once, as long as the map or a card follows it;
`reach-pictures.ts` lays the pictures on the map, `common.ts` what several radios all reach;
`radio-card.tsx` is the card and the key, `sight-radio.tsx` the line of sight's part.

## Building heights

`scripts/offline-maps.py building-heights` downloads IGN's BD TOPO one département at a time and
keeps its outlines and heights (`data/sources/building-heights/fr-<code>.heights`, written by
`web-backend/src/fork/background_build/building_heights.py`). `tools/basemap` reads them when the
background map is made (`BuildingHeights.java`): a building without a height in OpenStreetMap
takes that of the IGN building covering most of it, marked `height_source` = `ign`. Everything
reads the map's own `height`. The map's manifest says whose heights it has: made again, those
deleted since are downloaded first.

## Satellite images by date

`web-backend/src/fork/satellite_dates/` (its calls are listed in `__init__.py`) and
`web/src/fork/modules/satellite-dates/`: Sentinel-2 images of chosen places. `catalogue.py`
finds the passes (Earth Search), `cut.py` reads only the area out of each image (rasterio),
`clouds.py` measures how clear it is, `store.py` keeps the files in `data/map/satellite-dates/`
(with `radio/`, the only folders of `data/map/` the backend writes in), `places.py` the places
(`userdata.satellite_place`). The images are drawn above the light roads, under the bold ones:
`modules/roads` says where that is (`services/background.ts`, `dataStart`).
