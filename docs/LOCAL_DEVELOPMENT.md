# Local Development

This guide gets you from a fresh clone to Open Infrastructure Map running on your
own computer: your own database, tile servers and backend, built from OpenStreetMap
data for the region you choose. Once set up, everything can work without internet,
including searching for places; only street-address search needs an optional Photon
server.

For *what* the fork changed and *why*, see [HISTORY.md](./HISTORY.md).

---

## Prerequisites

| Tool | Version | Notes |
|------|---------|-------|
| Docker + Compose v2 | Docker 24+ | `docker compose` (not `docker-compose`). Runs the database, Tegola and the backend |
| Node.js + npm | Node 20+ | Runs the frontend |
| curl, python3, unzip | any | Used by the setup scripts |
| [uv](https://docs.astral.sh/uv/) | any recent | **Required**: the scripts' Python environment (`scripts/pyproject.toml`: made and kept up to date by uv on first use, in `scripts/.venv`), extra data (French electricity/gas networks, biomethane, ICPE: `scripts/extra_data.py`), the Wikidata cache script, and running the backend outside Docker. Install: `curl -LsSf https://astral.sh/uv/install.sh \| sh` |
| Free disk space | depends on region | The raw extract (46 MB for Luxembourg, 33 GB for Europe, ~95 GB for the world) plus the database (roughly 1 GB for Russia). The script checks before starting |

`launch.sh` checks these and tells you what's missing; it never installs anything.

---

## Quick start

```bash
git clone <your-fork-url>
cd openinframap
bash scripts/launch.sh
```

`launch.sh`:

1. Checks the prerequisites.
2. If there's no map database yet, runs `build-region.sh` (below) so you can pick a
   region, or import a ready-made one.
3. Creates `web/.env` and `web-backend/.env` if they don't exist.
4. Starts the Tegola tile server.
5. Asks **"Start the app now?"**: it starts the backend and the gate (Docker),
   opens the frontend in a new terminal window, and opens http://localhost:5173 in
   your browser once it's up.
6. Offers to fill the Wikidata cache for offline popups (with a time estimate).

For a quick test, pick **Luxembourg**: it builds in under a minute.

**Every time after that:**

```bash
bash scripts/start.sh
```

It asks nothing: it starts the database, Tegola and the backend, opens the frontend
window and the browser. Anything already running is left alone.

**To stop:** Ctrl+C in the frontend window (or close it), then `docker compose stop`.

### Logging in

The whole app is behind a login. On this computer, `start.sh` opens the frontend's
dev server, **http://localhost:5173** (your changes show at once). From another
computer, and on a computer without Node.js, it's the gate: **https://<this
computer's address>:8800**, serving the page as last built into its image (the gate
is rebuilt by `start.sh` and the export when the frontend changed).

**The browser warns the first time** ("Your connection is not private"): the gate
made its own certificate (nobody else vouches for it), so choose **Advanced →
Proceed**, once per browser. The connection is encrypted all the same: passwords
and the session don't cross the network in clear. To avoid the warning, install
`data/local/gate/cert.pem` as a trusted certificate on each computer (browser or system
settings, "Certificates" → import). The certificate is valid 10 years, for
`localhost` and this computer's name and network addresses when it was made; if the
address changes, delete `data/local/gate/` and restart the gate (`docker compose restart
gate`) to make a new one.

- **The first time**, the page asks you to create the first account: it's an admin.
- **Admins** add the other accounts in **Settings → Accounts** (nobody can sign up
  alone), set new passwords, and give the **Admin** right (manage accounts). An
  account can be disabled.
- **Log out** (the person among the buttons, top right) ends the session; otherwise it lasts 30 days
  from the last visit.

Behind it, the **gate** (`gate/nginx.conf`, the `gate` Compose service) is the only
way in from the network: it checks the session on every request, for the map tiles,
the background map and the page too. The database, Tegola, the backend and the
background map server only listen on this computer (127.0.0.1), and the backend
refuses any call without a session too. One path is open, `/peer/exchange`: the messages
of linked computers, read only when sealed by one of them. The frontend dev server (port 5173) only
listens on this computer; it passes the same requests to the same services.

---

## Using the map

- **Keys:** **?** lists every keyboard shortcut; **/** or **Ctrl+K** the search box.
- **Top left:** the search box; a result chosen is pinned and highlighted, its
  details shown, your layers left as they are. Below it, clicking anything on the map opens its
  **details** (and highlights it). **–** shrinks a panel to its title, **×** closes it.
- **Bottom left** (next to the scale): where the cursor is: latitude, longitude and the
  military grid reference (MGRS); press **G** with the pointer on the map to copy the
  grid reference there. The search box also finds your own items in My layers by
  name, type or notes, as the layers list's search does ("In Recon (My layers)",
  first among equally good matches; picked: selected), grid references ("32T LT 725 899"),
  and points of interest (shops, restaurants, offices...: not car parks nor
  information boards) by name ("paul"), name and town ("paul molsheim"), or kind and
  town in French or English ("boulangerie molsheim", "bakery molsheim"), the nearest
  to the map first ("Bakery, Gare Montparnasse, floor 0"); picked, its card shows
  its address, opening hours, phone and website, offline.
  It also finds streets and paths ("rue de la gare", "rue de la gare molsheim": the
  nearest first), rivers, canals, streams and lakes, bridges and tunnels named as such
  ("pont de normandie", "tunnel du mont-blanc"), peaks and passes with their
  altitude; picked, the map fits the whole street or river, lit whole. In France, with the extra
  data: communes by INSEE code ("67482") or postcode ("67000": every commune it
  covers), neighbourhoods by name ("neudorf"), code ("6748224") or the building
  numbers' start ("STR-NES"). A kind near a place: "pharmacie près de Molsheim",
  "hospital near Colmar", the nearest first with how far each is, within the
  distance set in Settings → Search (20 km at first) or typed ("pharmacie à 5 km de
  Molsheim"). Radio sites (with the ANFR's extra data) by their ANFR number, a
  support's ("1502603") or a station's ("0670031153", as Cartoradio shows them), or
  by what they're for near a place ("relais près de Molsheim", "émetteur près de
  Strasbourg"). Addresses (with the Base Adresse Nationale's extra data): a number
  and its street, its town or postcode if wanted ("12 rue de la gare molsheim", "12
  bis rue de la gare 67120"), the nearest to the map first. Companies (with SIRENE's
  extra data), open and closed: by name and town ("boulangerie paul molsheim"), SIRET
  or SIREN; picked, a card with what it does, its company, address, since when it's
  open or when it closed, its employees and SIRET, then (with INPI's extra data) the
  people and companies running it: a company there is a link to its own card. A
  town, commune or postcode picked shows its council (with the Interior's register's
  extra data): its lists (label, share of the votes, seats), then the mayor, the
  deputy mayors and the councillors, the opposition's with their list; a name opens
  that person's card: born (the year), profession, each of their mandates. People
  aren't searched for here (a screen of their own is planned).
  Closed companies come after the open ones,
  marked "closed in 1995"; Settings → Search → **Find closed companies too** leaves
  them out. IGN's 1:25 000 sheets (with their extra data): by number ("097_028",
  "97 28") or "carte", "feuille" or "sheet" and the title ("carte molsheim"); picked,
  the map fits the sheet and outlines it. IGN's current numbers: the classic TOP 25
  ones ("3716 OT") aren't published as open data. Airports and airfields by their ICAO
  or IATA code ("LFST", "sxb"; every aerodrome with one). Numbers on roads and
  railways: a distance marker ("D422 PR12", "PR 12 D 422"), a motorway exit ("sortie 4
  A35", "A35 exit 4"), a railway kilometre point ("PK 412.3 Strasbourg") or a level
  crossing ("PN 42 Molsheim"); OpenStreetMap ids ("way 4487769", an openstreetmap.org
  link) and Wikidata ids ("Q90"); the Army's units ("2e REP", "152 RI", "régiment de
  marche du Tchad", at their garrison: its camp or barracks where that's certain, else
  the town); coordinates in Lambert-93 ("1050000 6840000") or UTM ("32U 401234
  5381234"). Localities (lieux-dits), lone houses and farms are places too, and
  natural features (forests, glaciers, valleys, cliffs, caves, springs) are found
  like streets; place names match without their accents ("foret de haguenau"). The
  **In view** chip beside the box keeps the results to what's on
  screen; the empty box, clicked, lists your last ten picks.
- **Top right, the buttons,** in three groups: first the view (zoom, **3D**, below),
  then what's on the map: **Data layers** (the
  stack: what's on the map and its key: tick a category, unfold it ▸ to tick its rows),
  **My layers** (the pencil), **satellite** (pressed: satellite imagery under the data;
  again: the map; greyed where there's no imagery, its tooltip says why). Click a panel's button to open it next to the buttons; click it again
  (or ×) to close it. Only one is open at a time; the open one's button is outlined.
  Long panels scroll inside. **3D**: the map tilts, the ground takes its relief
  (true heights, where terrain is downloaded) under a sky, buildings rise to
  their height, and over the map the hill shading comes on (the relief is hard to see
  without it; off again with 3D if 3D switched it on); drag with the right mouse button, or Ctrl and drag, to tilt and turn it;
  click again for the flat map facing north, which can't be tilted. At the bottom:
  **print** (the printer), **Settings**
  (the gear: background map and address search servers, see below; **Debug**: the
  map's zoom, scale and what is under the pointer, and a clicked thing's raw data
  under its details; admins: accounts) and **your account** (the person: who is logged in, **Log out**).
- **About this map** (its region and the date of its data, the datasets, how to use
  it, credits and licences): in the credits at the bottom right (ⓘ).
- **Print:** the map as a PDF: title, A4 or
  A3, landscape or portrait. While the print window is open, a frame on the map
  shows what will be printed; move or zoom the map under it. The map fills the
  page (quarter-inch margins, what nearly every printer can print to; print at
  actual size, 100 %, for the written scale to be true), with a box over its bottom-right
  corner: the title, the date, a legend of what's shown, the scale, the centre's
  grid reference; north in the top-right corner.

---

## Building the map database

```bash
bash scripts/build-region.sh
```

It starts by listing what's already on this computer (downloads, exports, EEZ
boundaries, Wikidata cache, recent builds), then shows a menu:

```
      1) Africa                     7.4GB
      ...
      8) Russian Federation         3.9GB  ✓ downloaded 2026-10-14
      9) South America              3.9GB
     10) Whole world (planet)        89GB  slow — takes hours, see the warning
     11) Luxembourg                  23MB  ✓ ready-made export (OSM data as of 2026-10-13) — imports in minutes
     12) Search for a country, state or province...
     13) Use an .osm.pbf file I already have
```

All questions come first; after that it runs unattended:

1. **Download** from Geofabrik (or planet.openstreetmap.org for the world) to
   `data/sources/osm/`. Resumable and checksum-verified. If you already have the region and
   Geofabrik has a newer extract, it asks; the default is to keep yours.
2. **Filter** it down to infrastructure with osmium. The filter is generated from
   the imposm mapping, so the imported data is the same, just much faster
   (Russia: 3.9 GB → 53 MB).
3. **Wipe** the local database and **import** with imposm.
4. **Views, stats tables, places for the search box and search indexes.**
5. **EEZ country boundaries** (see [below](#eez-country-boundaries)) and a
   per-country stats snapshot.
6. **Restart Tegola** so it doesn't serve tiles from the old data.
7. **Background map** (optional, see [below](#offline-background-map)): made from
   the region's OpenStreetMap download (the same date as everything else), made again
   at each build once there.

If a region has a ready-made export, choosing it asks
**"Import it? (No = download and rebuild from scratch)"**.

Unattended, e.g. on a server or for batch builds:

```bash
bash scripts/build-region.sh --region europe --yes
bash scripts/build-region.sh --region planet --yes          # whole world
bash scripts/build-region.sh --pbf ~/my-extract.osm.pbf --yes
bash scripts/build-region.sh --region russia --rebuild --yes   # ignore an export
bash scripts/build-region.sh --help                          # all options
```

**Build history:** `data/local/logs/build-history.log` records every build, export and
import, and whether it finished, failed (and at which step) or was interrupted.

**Rebuilding faster.** A build reuses what's made from the same extract and code as
last time, kept in `data/cache/osm/`: the filtered extract,
the fork's objects' rows (`<region>-latest.objects/`), the buildings' interiors
(`<region>-latest.indoor.dump`), and the background map; Agence ORE's lines aren't
checked against OpenStreetMap again if they were against this data already. France
with the same extract: about 2 hours → about 30 minutes (measured:
docs/plans/archive/faster-builds.md). After a change in the SQL only (`schema/fork/`: the
sites, places, search...), no full build:

```bash
bash scripts/rebuild-sql.sh            # the SQL steps again on the database built (~20 min for France)
bash scripts/rebuild-sql.sh --sites    # the critical sites' only, after a change in them (~10 min)
bash scripts/rebuild-sql.sh --objects  # the fork's objects read again from the extract first (their loaders changed)
```

It refuses when what imposm imports would change (its mapping): then build in full.

**Losing the internet:** every download (the region, the background map, satellite
imagery, extra data, the Wikidata cache) waits for the connection to come back, up
to 15 minutes, and then goes on where it stopped. A download that hangs is stopped
after 2 minutes without progress and tried again. If the connection doesn't come
back, the script stops and keeps what was downloaded: run the same command again
to go on. (Change the wait with `NET_WAIT_SECONDS=1800 bash scripts/...`.)
If only that server stops answering while the rest of the internet works (for 2
minutes), it has most likely blocked this computer for asking too much (IGN's
aerial photo server does after a while): the script says so and stops at once,
keeping what was downloaded. Try again a few hours later, with a smaller area.

### Typical times

Measured on this project's dev machine; your download speed dominates.

| Region | Download | Filtered | Build |
|--------|----------|----------|-------|
| Luxembourg | 46 MB | 0.3 MB | ~30 s |
| Russia | 3.9 GB | 53 MB | ~1.5 min (after download) |
| Whole world | ~95 GB | est. a few GB | est. a few hours, mostly download and filtering |

---

## Offline background map

The background map (streets, buildings, place names) is only ever local: where
none is there the background is empty. Ask for it in the offline maps menu (`bash
scripts/offline-maps.sh`, or in `build-region.sh`): Add, the area, *Background map*.
Always full detail (to zoom 15, buildings included). It's **made** from the area's
OpenStreetMap download (the build's, or Geofabrik's, downloaded if it isn't there)
with [Planetiler](https://github.com/onthegomap/planetiler) and Protomaps' own
profile ([protomaps/basemaps](https://github.com/protomaps/basemaps), version 4.15.2,
the code of Protomaps' daily build): the same map, layers and building ids as
Protomaps' files, from the same OpenStreetMap date as the build's data. Each build
makes the region's again once it's there. The menu shows each area's edition (its
OpenStreetMap date). Several areas can be made; they show together. Its other data
(Natural Earth, OpenStreetMap's land and water, Daylight's land cover, QRank:
2.4 GB) is downloaded once into `data/sources/basemap/`; Planetiler's working files
go to a Docker volume (`basemap-work`) on Docker's disk. The whole world is
Protomaps' file itself, downloaded (~140 GB); the whole world to zoom 8 (560 MB:
every country's borders and names zoomed out) comes by default with any download
and every build.

It's saved as `data/map/offline-maps/<region>.pmtiles`. The backend serves every background map there
together (each tile from the first file that has it, so several areas show at
once), at `/background`, the frontend's default.

Zoomed out: Protomaps' tiles hold every building, small road and path, and the
tunnel marks, only from zoom 14 or 15. Right after an area is downloaded, what they
leave out zoomed out is made from its zoom 15 tiles into
`data/map/offline-maps/<region>.zoomed-out.pmtiles` (France: 17 minutes, about 360 MB): the
buildings big enough to see at zooms 12 to 14, the roads at zooms 8 to 13 (secondary
roads from 10, tertiary from 11, small roads from 12, paths from 13, tunnels dotted;
drawn the way Planetiler draws them, a motorway's two carriageways overlapping into
one road zoomed out; near a border, what the area's map hasn't beyond it comes from the world map, enlarged), and the railways at zooms 6 to 15, ranked from
OpenStreetMap: main lines from zoom 6, branch lines from 8 (narrow-gauge and tourist
ones too, those long enough to see), trams, metro and
industrial lines from 11, sidings and yards from 14, close tracks as one line up to
zoom 14 (trams and metro at every zoom). From zoom 12 each tram and metro line is
drawn in its lane and colour, side by side where lines share a track, joined
through junctions, by LOOM (University of Freiburg, built from `tools/loom`) into
`data/map/offline-maps/<region>.transit.pmtiles` (France: 9 minutes, 5 MB; the build says
which lines it couldn't draw). The railways come from the region's OpenStreetMap extract
(`data/sources/osm/<region>-latest.osm.pbf`, the build's, downloaded if missing: France
5 GB), cut into `<region>.railways.osm.pbf` with the tram and metro routes (France:
3.5 minutes, 20 MB); its taxiways into `<region>.taxiways.osm.pbf`, so the stand
lead-in lines some airports map as taxiways aren't drawn. The backend adds them to the background
map's tiles; *Data layers → Background map → Buildings* shows the buildings. For an
area downloaded before, the menu offers *Buildings, roads and railways zoomed out* (or
`uv run --project scripts scripts/offline-maps.py zoomed-out --area france`). Removing the area removes them too. Unattended: `build-region.sh --basemap full`, or
`uv run --project scripts scripts/offline-maps.py maps --source protomaps --area france --yes`.

Terrain comes with it, always: the area's elevations (for contour lines, hill
shading and the 3D relief), cut from [Mapterhorn](https://mapterhorn.com)'s terrain
tiles to zoom 13 into `data/map/offline-maps/<region>.terrain.pmtiles` (6.6 m pixels;
in France IGN's RGE ALTI and LiDAR HD, elsewhere mostly Copernicus' 30 m; France
5.6 GB, Luxembourg 43 MB). Its size is in the background map's. For an area
downloaded before, the menu offers *Terrain* (or `uv run --project scripts scripts/offline-maps.py
terrain --area france --outline data/map/offline-maps/.area-france.geojson`). The
backend serves every area's terrain together (`/terrain`); *Data layers → Terrain →
Hill shading* (on at first) shades the hills, over the map and, fainter, over
imagery; *Contour lines* draws them as on military maps (every fifth line heavier
with its height; 100 m apart zoomed out, then 50, 20 and 10 m closer in; dashed
supplementary lines at half the interval on level ground; ticks inside hollows),
made by the backend from the terrain; it unfolds into a tick box for each of those
parts; a click on one lights it as far as the map shows it, and further as the map
moves; *Relief in 3D* (on at first): in the 3D view, the ground rises with the
terrain; unticked, the 3D view stays flat (buildings still raised). The coordinates box at the bottom left shows, besides where the cursor is,
the ground's height (Alt) and slope (degrees and per cent), the magnetic
declination (Decl), and the distance and bearing from your last click on the map
(From click, in the north chosen in My layers' settings; Escape forgets the click);
a clicked thing's details show its height (an area's at its middle). Narrower
windows leave out the latitude and longitude, phones all but the grid reference
and the height.

*Data layers → Landmarks* (off at first) helps find where you are by looking around:
**Peaks and passes** with their altitude (the ones that dominate first, the others
closer in; "about" when the altitude is the terrain's), **Tall towers** (masts, towers,
church towers, water towers, lighthouses of 50 m or more, with their height) and
**Amateur radio repeaters** (with `uv run --project scripts scripts/extra_data.py import
fr-ref-repeaters`: the REF's list, 2 MB once; a click lists a place's repeaters with
their frequencies, tone and mode; those off the air have a tick box, off at first).

A click on a street, a numbered road or a railway selects all of it, with its length: a
street within its commune, a motorway (A), a national road (N) or a railway line across
France, another road as far as its pieces touch.

## Satellite imagery (offline)

One menu for offline maps (satellite imagery, aerial photos, background maps), in
`build-region.sh` (after the background map; what you choose is downloaded after
the build) and on its own, for the region you already have, without rebuilding
(your map data and layers stay):

```bash
bash scripts/offline-maps.sh      # the menu; reload the map's page to see what's new
```

```
Offline maps                                        273 GB free

 Area         Source              zoom      size
 World        Blue Marble 500 m   0–8     285 MB
 France       Sentinel-2 10 m     5–13    512 MB
 France       IGN 20 cm           12–17   1.3 GB   2/96 départements

 1 Resume   2 Add   3 Remove   4 Settings      Enter: quit
```

- **Add**: an area (the region built, one you have, the world, or a search), then
  what it can have, with what's there and what's left. Only what makes sense is
  offered: Sentinel-2 stops at zoom 11 where aerial photos take over at 12 ("IGN
  from 12"); an area inside one you have to the same zoom isn't offered again.
  Blue Marble and Sentinel-2 come at their most (no zoom question); aerial photos
  ask the zoom (17 by default, 18 and 19 shown with their sizes), IGN also which
  départements (Enter: all; `?` lists them, ✓ there, ◐ stopped). Then the plan
  (kept, download, time, room needed) and *Start?*.
- **Resume**: a download stopped (no connection, the server blocking, Ctrl+C)
  goes on from where it was.
- **Remove**: shows what could be freed (a file another one covers).
- **Settings**: a speed cap (MB/s) and the aerial photos' usual zoom, kept in
  `data/map/offline-maps/settings.json`.

One download runs at a time; a second window shows it instead of starting another.
What's in `data/map/offline-maps/` is listed in `data/map/offline-maps/inventory.json`, made from the
files themselves each time (copy the folder and it comes along). Unattended:
`uv run --project scripts scripts/offline-maps.py maps --source fr_ign --units 33 40 --zoom 17 --yes`,
or `--resume --yes`.

It's shown with the
**satellite button** (top right) off: the map (each kind of area its own pale shade,
roads white with a grey edge); on: imagery with place names and borders (buildings,
when on, filled like roofs). **Data layers → Roads and railways** (*Roads*,
*Railways*, *Narrow-gauge and tourist railways*, *Trams and metro*, or the heading for
all) draws them bold, the
same at every zoom, over the map or over imagery: motorways orange, trunk roads
(voies express) amber, primary roads yellow, secondary pale yellow, smaller white;
each tram or metro line in its own colour, side by side where lines share a track
(in a tunnel see-through inside its outline). Unticked, roads show light over the
map, railways and trams as the map's own (railways from zoom 11, trams from 14; the small
railways light too once *Railways* is ticked). Clicking a road shows its
name and numbers (A35, E25) at every zoom; clicking a tram or metro line (from zoom
12) highlights the whole line and its stops, each named. Each entry unfolds to its kinds, each with a tick box (sidings, yards and depots
unticked at first).

Three kinds, each adding detail to the one below (sizes are what's kept on disk):

| What | Covers | Size |
|---|---|---|
| NASA Blue Marble, 500 m, to zoom 8 | the whole world, one file for every region (`world.sat-overview.pmtiles`), downloaded once | ~330 MB, about an hour |
| Sentinel-2 10 m, cloud-free composite (2021), zoom 7 to 12 or 13 (Blue Marble further out) | the region you built, **another country or region** (searched by name), or **the whole world** | France to 12: ~200 MB (reads ~13 GB from ESA); to 13: ~800 MB (reads ~51 GB) |
| Aerial photos, 8 to 60 cm, from zoom 12 (17 by default; France: to 19) | the countries that publish them openly (below), cut to the area chosen | a département to 16: a few GB, hours |

The whole world with Sentinel-2 (land only; no Antarctica), by last zoom:

| To zoom | Kept | Read from ESA |
|---|---|---|
| 9 | ~0.8 GB | ~40 GB |
| 10 (default) | ~3 GB | ~150 GB |
| 11 | ~12 GB | ~600 GB |
| 12 | ~47 GB | ~2.4 TB |
| 13 | ~190 GB | ~9.4 TB |

Aerial photo sources (`uv run --project scripts scripts/offline-maps.py sources`): France (IGN, 20 cm,
see below), Spain (PNOA, 25 cm), the Netherlands (PDOK, 8 cm), Luxembourg (20 cm), Austria
(basemap.at, 30 cm), Belgium (Flanders and Wallonia, 25 cm), Germany (North
Rhine-Westphalia 10 cm, Bavaria 40 cm, Berlin 20 cm), Czechia (ČÚZK, 20 cm), Poland
(Geoportal, 25 cm), Estonia (25 cm) and the United States (USGS/NAIP, 60 cm–1 m, to
zoom 16). All open data; each map shows its credit. Not offered: Switzerland (its
terms want offline copies from its file downloads, not its tile server), Denmark
(needs a key), Norway, and Google, Bing or Esri imagery (their terms forbid offline
copies). The menu shows each one's size and time for the area: they're fetched tile
by tile (about 10–20 a second), so a whole country to zoom 17 takes days. The
estimates count the region's whole outline, coastal sea included, so they're upper
bounds. A download that's stopped goes on where it stopped when run again.

**France (IGN's BD ORTHO)** comes as IGN's own files, one département at a time:
IGN's tile server blocks a computer that asks for its tiles by the million. Each
département is downloaded whole (its 20 cm photos, about 5 GB per 1,000 km²;
Bas-Rhin 23 GB) whatever the zoom you keep, made into WebP tiles here (zoom 12 up
to 15–19), then the download is deleted: the disk holds the tiles and one
département's files at a time. The menu asks the last zoom, then which départements
(their codes; Enter: all of the area's). Kept on disk, all of France: ~12 GB to
zoom 15, ~130 GB to 17, ~2 TB to 19 (one département to 19: ~20–30 GB). Bas-Rhin
to zoom 17: 1.17 GB from a 22.8 GB download. To cap the download speed (MB/s, all
parts together): `OIM_MAX_RATE=10 bash scripts/offline-maps.sh`, or `--max-rate 10` on
`uv run --project scripts scripts/offline-maps.py bdortho …`. Each
département is its own file (`fr-67.sat-detailed-fr_ign.pmtiles`); one already
there to the zoom asked is skipped, a higher zoom makes it again.

**Adding more detail later**: run `bash scripts/offline-maps.sh` again, Add, and
choose a higher zoom. The file is made again up to it, and what you have stays
until the new one is finished; the menu shows what you have and offers only more.

Everything in `data/map/offline-maps/` is shown, whatever area it's of; past a file's last
zoom its imagery is stretched (blurry), and where a file has nothing the one below
shows. Without
questions: `build-region.sh --maps "sentinel2 fr_ign"` (downloaded in the background once the build is done, the build not waiting; logged in `data/local/logs/`),
or `uv run --project scripts scripts/offline-maps.py maps --source ID --yes` (`--area`, `--units`,
`--zoom`; `--help` lists the sources).

## Sharing a built database (export / import)

Building a big region, and especially the world, takes time. Save it once:

```bash
bash scripts/export-db.sh
```

This writes:
- `data/map/exports/<region>.oimdb`: the database, compressed (Luxembourg: 23 MB).
- `data/map/exports/<region>.json`: region, OSM data date, checksum.
- Optionally `data/map/exports/docker-images.tar.gz` (~870 MB, shared by all exports):
  the project's Docker images, so a computer **without internet** can run it.

Once a region has an export, it's kept up to date: when the database no longer
matches it (rebuilt, or other extra data), `build-region.sh` (at the end; skip with
`--no-export`) and `start.sh` (once the map is up) export it again, without asking.
Ctrl+C skips it; the old export stays until the new one is complete. Your own
layers don't count (they're kept per computer).

To run the map on another computer, put everything on a drive (next section). On one
that develops the app too, import the export directly:

```bash
bash scripts/import-db.sh data/map/exports/russia.oimdb
```

The import checks the file isn't damaged and warns if the export was made with a
different version of the import mapping or views. An incomplete database (a table the SQL files
make is missing) isn't exported: run `rebuild-sql.sh`.

## The app on an external drive

```bash
bash scripts/prepare-drive.sh /run/media/you/YourDrive
```

It puts the whole app in the drive's `openinframap/` folder: the code (as committed),
`data/map/` (maps, the database's export, the Docker images; the last two made again
first when out of date) and `data/installers/`. Run it again after a rebuild, new maps
or new code: only what changed is sent. France, with all its imagery: about 140 GB.

When wiki pages are kept on this computer ("Wiki pages kept on this computer", below), it asks whether
those files go too (Wikipedia: 110 GB more). The drive then has its own Kiwix server, and wiki links open
there without the internet; without the files they go online. An update keeps the choice by default.

Format the drive as **exFAT**: Linux and Windows both read it. ext4 works, on Linux
only; FAT32 can't hold files over 4 GB (refused).

**On the other computer** (Intel/AMD, about 40 GB free, no internet needed):

| | Start | Before unplugging |
|---|---|---|
| Linux | `bash run.sh` in the drive's `openinframap/` | `bash run.sh stop` |
| Windows 10 22H2, 11 | double-click `run-on-windows.bat` | Enter in its window |

The first start installs Docker from the drive if there's none, loads the images and
copies the
database into Docker (15 minutes for France from an SSD); the next ones take seconds. `START-HERE.txt`, at the
drive's root, says the same to whoever plugs it in.

- **What stays on the computer:** the database (a Docker volume of its own project,
  `openinframap-drive`: a development copy on the same computer isn't touched) and
  `~/.local/share/openinframap/` (the gate's certificate, My layers' copy during an
  import). The drive is only read.
- **My layers and accounts:** the first import brings those of the computer the drive was
  prepared on; after that each computer keeps its own.
- **After an update of the drive**, the next start imports the new database.
- **The names of company officers and elected officials are on it**, like the rest of the
  database, readable by whoever has the drive.
- **On Windows**, WSL (Windows' own Linux) is installed from the drive, with an Ubuntu
  named `openinframap` in which Docker and `run.sh` run; the first time, Windows must be
  restarted once. The map only answers on that computer, not from the network. To remove
  it all: `wsl --unregister openinframap`.
  **Not tried on a real Windows computer yet.** To look at first: does the double-click
  get to the restart, then to the map; how fast the satellite imagery shows (it's read
  from the drive through WSL).

---

## EEZ country boundaries

EEZ = Exclusive Economic Zone. This marineregions.org dataset has one shape per
country covering its land and sea, and the backend uses it to assign features to
countries, including offshore ones. **Search and the `/stats` country pages need
it**; the map works without it.

It's free (CC-BY 4.0) but behind a short form, so it's the one manual download.
`build-region.sh` explains it, prints the link and opens the page:

1. Open https://marineregions.org/download_file.php?name=EEZ_land_union_v4_202410.zip
2. Fill in the form and download `EEZ_land_union_v4_202410.zip` (~19 MB).
3. Leave it in `~/Downloads`, or save it in `data/`.

Type `skip` to build without it. Once the zip is there, every later build imports
it automatically: the first converts it (which needs the internet), the next ones reuse
the result, kept beside it.

---

## The backend

The backend (stats pages, search, Wikidata popups) runs in Docker as the `backend`
service on port 8001. `start.sh` and `launch.sh` start it.

```bash
docker compose up -d backend
docker compose logs -f backend    # its log
```

**Developing the backend?** Run it on the host instead, with auto-reload:

```bash
docker compose stop backend
cd web-backend
cp .env.example .env              # launch.sh creates it for you
uv run uvicorn src.main:app --reload --port 8001
```

---

## Environment files

`launch.sh` creates both if they're missing.

### `web/.env`

```
# Infrastructure tiles from the local Tegola.
VITE_TEGOLA_URL=http://localhost:7800
# The local backend.
VITE_BACKEND_BASE_URL=http://localhost:8001
# Optional: another background map server (Protomaps schema), full {z}/{x}/{y}
# URL. Unset: the backend's, every background map downloaded (only local tiles).
# VITE_BASEMAP_URL=http://localhost:8080/region/{z}/{x}/{y}.mvt
# Optional Photon server for street-address search (not set up by the scripts).
# VITE_PHOTON_URL=http://localhost:2322
# The Kiwix server showing the wiki files kept here. Empty: wiki links open online.
# VITE_WIKI_URL=http://127.0.0.1:8094
```

### Changing the background map without editing `.env`

**Settings** (the gear among the buttons, top right) shows which
background-map URL is in use and where it comes from (built-in default, `web/.env`,
or this tab). You can paste another `{z}/{x}/{y}` URL there and it switches
immediately; **"How do I change the default?"** explains the `web/.env` setting.
Changes made in the panel only last until you close the browser tab.

### `web-backend/.env`

Only used when running the backend on the host (the Docker service sets its own).

```
DATABASE_URL=postgresql+asyncpg://osm:osm@localhost:5432/osm
# DEBUG=true    # disables HTTP cache headers
```

---

## Where the data is

Everything the scripts download or make is in `data/` (never in git), in folders
that each say, in their `README.txt`, what happens if they're deleted:

| Folder | What | Copy it? |
|---|---|---|
| `data/map/` | what the app needs: the offline maps (`offline-maps/`), the Wikidata cache (`images/`, `wikidata_json/`), the exports (`exports/`) | yes: `prepare-drive.sh` does |
| `data/local/` | this computer's own: the gate's certificate, My layers' copy made during an import, Agence ORE's lines as imported (3 to 4 hours to download again), checks, logs | no |
| `data/sources/` | what the map is made from: OpenStreetMap extracts (`osm/`), extra data's files (`extra/`), the background map's other inputs (`basemap/`), IGN's building heights, sea boundaries (`eez/`). **Don't delete it:** the next rebuild needs it, and some of it takes days to download again | no |
| `data/cache/` | made here from the sources, to rebuild faster. Can be deleted any time | no |
| `data/installers/` | Docker and the development tools, for computers without the internet (below) | yes, with the map |

### Installers for computers without the internet

```bash
uv run --project scripts scripts/fetch_installers.py          # all of them (about 5 GB)
uv run --project scripts scripts/fetch_installers.py --list   # what it would download
uv run --project scripts scripts/fetch_installers.py --only windows
```

It keeps, in `data/installers/`:

- **Docker for Linux:** Docker's own packages for Ubuntu 22.04, 24.04, 26.04 and
  26.10, Debian 12 and 13, Fedora 43 to 45, RHEL 8 to 10 (also Rocky, Alma, CentOS
  Stream), each for Intel/AMD and ARM; Docker's standalone programs for any other
  distribution. Install with `bash data/installers/install-docker.sh`: it picks the
  right ones.
- **For Windows (Intel/AMD):** WSL, Ubuntu for it, and the packages Docker needs there
  (`run-on-windows.bat` installs them; Docker itself is Ubuntu's, above).
- **Development tools:** Node.js, uv, Python for uv, 7-Zip, for Linux and Windows.

`README.txt` there says which file is for which computer; `manifest.json` lists each
file's address and checksum. Run it again to add newer versions (what's there stays).
When Docker or another tool is missing, `launch.sh`, `start.sh`, `build-region.sh`
and `import-db.sh` point there.

## What works offline

| Feature | Offline? |
|---------|----------|
| Infrastructure map (power, telecoms, pipelines, water) | Yes, from local Tegola |
| Background map (roads, buildings, labels) | Yes, where you downloaded it (the world to zoom 8 comes with any download); nothing elsewhere: there's no online one |
| Search for places (countries, cities, towns, villages, hamlets, suburbs, islands) | Yes, for the built region. Cities and towns are listed before infrastructure with the same name |
| Search for power plants and substations | Yes. Names that start with what you type come first, then names with a word that does ("vianden" also finds "Centrale de Vianden") |
| Search for coordinates | Yes |
| Search for street addresses | Only with a [Photon](#optional-photon-address-search) server |
| `/stats` and country pages | Yes (need the EEZ boundaries) |
| Wikidata popups | Yes, for what's in the cache; otherwise fetched online |

The map only has data for the region you built; elsewhere the infrastructure layers
are empty. There are no live updates: rebuild to refresh.

---

## Optional: Photon address search

Places in your region are found without any extra setup. For street addresses (and
places outside your region) the app can also ask a
[Photon](https://github.com/komoot/photon) server. Setting one up isn't handled by
the scripts: pre-built indexes are large (Europe 32 GB, world 63 GB). Once you have
one, set it in `web/.env` and restart the frontend:

```
VITE_PHOTON_URL=http://localhost:2322
```

or try it for the current tab in **Settings** ("Address search
(Photon, optional)"), which also checks that the server answers.

## Clicking things on the map

Clicking anything on the map shows its details in a **panel on the left** (not a
popup over the map) and highlights it: icons get a glowing circle, areas an
outline, lines a glow. A **power line** is highlighted up to the stations at its
ends; the panel names them and the length, and **Show whole line** zooms to it.
**–** minimises a panel (the highlight stays), **×** closes it (the highlight goes);
clicking the same thing again also deselects it. Picking a search result opens its
details the same way. Needs a database built with this feature
(`build-region.sh` builds the network automatically).

## Wikidata image cache

When you click a feature with a `wikidata` tag, the popup asks the backend for
`/wikidata/{id}`. The backend serves `data/map/wikidata_json/{id}.json` and
`data/map/images/{id}.*` if they're cached, and only otherwise calls Wikimedia.

```bash
uv run --project scripts scripts/fetch_images.py --json-only   # text only, seconds
uv run --project scripts scripts/fetch_images.py               # text and photos, 1 photo/second
uv run --project scripts scripts/fetch_images.py --count       # how many are missing
```

It follows [Wikimedia's API etiquette](https://www.mediawiki.org/wiki/API:Etiquette)
(one request per second, batched, descriptive User-Agent), so a continent can take
hours. Re-running skips what's cached; stop and resume any time. The cache is keyed
by Wikidata ID, so it's shared across regions.

## Wiki pages kept on this computer

With Wikipedia's file for [Kiwix](https://kiwix.org) in a folder (`wikipedia_<language>_all_...zim`)
and a Kiwix server showing it, a card's Wikipedia link opens there, with a green dot on its icon. A
page the file doesn't have opens online, and so do all of them when the server isn't running or the
map is opened from another computer.

```bash
uv run --project scripts --group wiki scripts/wiki_pages.py /path/to/the/files   # once: which pages are there
uv run --project scripts --group wiki scripts/gem_wiki.py download               # Global Energy Monitor's wiki,
uv run --project scripts --group wiki scripts/gem_wiki.py pack /path/to/the/files  # made into such a file
```

`start.sh` looks again when the files change. Features without a picture get their article's first
photo (`data/map/wiki/photos/`). The server's address: Settings → Map sources, or `VITE_WIKI_URL` in
`web/.env`; each file has to be in the list the server is started with.

---

## Critical sites

The layer switcher's **Critical sites** group shows infrastructure from OSM that the
other layers don't: health and emergency services, government offices (town halls,
prefectures, tax offices, CAF...), places of worship, fuel stations and depots,
airports and ports, military sites, food supply, dams and landfills. Important ones show from zoom 8, the rest from zoom
12 or 14; zoomed out, a disc with a number stands for several of a kind nearby (a
lone one shows as itself). The key lists every kind; untick one to hide it, from
the discs' numbers too. With debug on, a clicked thing's details link to its page
on OpenStreetMap.

**Military** sites are sorted into military airfields, naval bases, barracks, schools,
offices, depots, ranges and training grounds, forts in use, radar and radio stations,
research, test and weapons establishments, other military areas, and disused
fortifications (grey, their own grey discs zoomed out; unticked at first). What a
site is comes from its OSM tags, else its name ("Dépôt de munitions" a depot,
"Station hertzienne" radio), else the sites around it (the blocks of a Maginot
ouvrage in use are the fort, but a work tagged disused, historic, a ruin or the
Maginot line's stays disused) or inside it (an unnamed area holding a depot is the
depot), or what stands in it (a radio tower: a radio station). A "Camp de ..." is a
training ground from 90 ha, else a garrison. Military airfields are listed under
Transport too, with one tick box for both: Transport's airports are the civil ones
(a civil airport's military part is a military airfield of its own); closed
airfields, civil or military, are drawn in grey with their tick box. A site
mapped twice under one name (a building and its grounds) is drawn once. To teach it a word, in any language, add a row to
`schema/fork/site-rules.sql`; to correct one site, add its OSM id, name and kind, with
why, to one of the lists in `schema/fork/`: `site-overrides-named.sql`,
`site-overrides-unnamed.sql` (unnamed military areas in use) or `site-overrides-closed.sql`
(closed), `site-overrides-not-military.sql`, or `site-overrides-likely.sql` (not confirmed: "other military
area", its details noting what it may be). Then run the build's SQL again (with no
other database work running), once all the corrections are in:
`bash scripts/rebuild-sql.sh --sites` (below).

## Shops and services

*Data layers → Places → Shops and services* (off at first) shows shops, restaurants, services,
hotels and leisure from zoom 16, those with known hours or a website first, all of them from
zoom 18. Each family has its tick box; *Open now* keeps only the places known to be open (one
whose hours aren't in OpenStreetMap isn't shown then). What Critical sites draws (pharmacies,
town halls, fuel stations...) isn't drawn again here. A shop has no status of its own: its
building has.

A card says open or closed and what comes next; click it for the week and when the hours
were last checked. The same in the search's results, the critical sites' cards and a building's
"What's inside" (click a line). Hours the reader can't make out are shown as written. The hours
are as old as the map's data: nothing says a shop has closed since.

To change which kinds are in which family: `schema/fork/poi-families.sql`, then
`bash scripts/rebuild-sql.sh`. The signs: `scripts/make_shop_icons.py`.

## Depots and warehouses

*Data layers → Critical sites → Depots and warehouses* (off at first) shows France's
depots by what they're used for, each use with its own tick box: the large ones from the
register of classified installations, the largest from zoom 6, and from zoom 11 the
smaller ones, a wholesaler or a warehousing company in a building of 2,000 m² or more. A
depot's details say its use, its goods and who is there when known, and **what says so**:
an official document (the sentence, its date and a link), the operator's own words, the
approved food sites, its activity or its name. What nothing tells is "unknown".

To correct one, or add what you know: its row in `schema/fork/depot-findings.sql` (its
number is in the ICPE register's link, or its SIRET for a smaller one), then
`bash scripts/rebuild-sql.sh`. What the public documents say comes from
`uv run --project scripts scripts/depot_documents.py` (hours, slow on
purpose: Géorisques stops answering a computer that asks fast; run again, it goes on where
it was; `--whole NUMBER` reads a site's older documents too) and
`scripts/depot_sentences.py NUMBER`, which prints a site's telling sentences.

---

## Extra data (not from OpenStreetMap)

Open data published by network operators. For now that's the French distribution
networks: every low- and medium-voltage line and street-level substation, and the
gas distribution pipes (`--only gaz` imports just those) and biomethane injection
points (`--only biomethane`), plus the classified installations (ICPE, Seveso
sites among them) from Géorisques (`import fr-georisques-icpe`), France's addresses
and companies, and IGN's 1:25 000 sheets, for the search box (`import fr-ign-sheets`:
20 MB; `import fr-sirene`: INSEE's SIRENE, 3.8 GB once,
10 GB in the database for France; `import fr-inpi-rne`: the people running them, from
INPI's business register, 15 GB once plus 4 GB of annual accounts kept for later, 6.5 GB
in the database; it needs a free data.inpi.fr account with "Accès au serveur SFTP –
Entreprises" granted, its user and password written in `data/local/inpi-login.txt` as
`user=...` and `password=...` lines; `import fr-elected`: the elected officials from
the Interior's register, mayors, councillors, deputies, senators, with the municipal
councillors' list and its political label in the 2026 election, 260 MB once, 130 MB in
the database for France; `import fr-ban`: the Base Adresse Nationale, a file per
département, 950 MB for France), the radio sites
(`import fr-anfr`: the ANFR's installations over 5 W, 65 MB once; 93,000
supports in France: Data layers → Infrastructure → **Radio sites (ANFR)**, off at
first, each mast or roof coloured by what it's for: radio networks and their
repeaters (PMR, TETRA), broadcasting, railway radio, maritime, aviation, radars,
satellites, radio links, mobile networks; its card lists the systems, operators,
structure, height, address and ANFR numbers; amateur radio has its own list, above), and the communes'
and neighbourhoods' outlines to number buildings (`import fr-communes`, 90 MB and
IGN's IRIS once: Data layers → Background map → **Building numbers**, each building's
number within its neighbourhood where INSEE splits the commune, "STR-NEU-12" in
Neudorf, Strasbourg, "MLS-NOR-12" in Molsheim's north, else within its commune,
"WIS-47"; from zoom 16, written whole
or as the number alone (Settings → Building numbers); they're made with the
background map (so the communes' outlines must be imported before it's made: a
background map made without them has no numbers; make it again), the same on every
computer with the same background map; a building's number holds from one build to
the next while its area's buildings don't change (one added or removed renumbers
those after it);
search "STR-NEU-12" or "wis 47" in the search box to go there (pinned; switch the
numbers on to read the others), the nearest place with that code first. Buildings no one could stand in, a staircase's steps drawn one
by one, aren't numbered and aren't drawn outside 3D. Buildings with a mapped floor plan (stations, shopping
centres, universities, hospitals) are tinted violet, and underground places outside
any building (metro and RER halls, the squares under La Défense) violet dashed; their
details offer **Floor** with a chip a floor: click one to draw that floor's rooms,
corridors, walls and stairs, the map under the building hidden (each building on its
own floor; click the chip again to hide it); a floor's plan takes no clicks (a click
there opens the building again), its rooms' names are written on it. Only floors with
rooms, corridors or open areas are offered. Any building's details list **What's
inside**, by floor: named shops, rooms and offices mapped with a floor,
and the background map's points of interest in the building ("Floor not given", left
out when it's the only group); not the fittings (lifts, benches, waste baskets,
waiting areas, parcel lockers, vending machines...); alike lines merged ("Gares ×4");
click a line to pin it on the map (and show its floor). Read at build from the whole extract, with buildings' names and the
other objects the fork uses (`bash scripts/import-indoor.sh` to read them again). A
building's details show its number, and its name when OpenStreetMap gives it one
("Cathédrale Notre-Dame"; found by the search too); from
[Agence ORE](https://opendata.agenceore.fr), so it applies to France, French regions,
Europe and the border strips of France's neighbours. Switch it on in the layer
switcher under **Not from OpenStreetMap** (power and gas are separate entries). It's
drawn like OSM lines of the same voltage (medium voltage as 20 kV, low voltage as
< 10 kV) and like OSM gas pipes; click a line to see its
source.

`build-region.sh` offers it when it covers the region you picked, as a menu: pick any
of electricity, gas, biomethane and ICPE (each with its size and download time), or
pass `--extra` (all) or `--extra-only gas,icpe`. Later:
`uv run --project scripts scripts/extra_data.py import --choose gas,icpe`.
The health places, shelters and fuel stations (`import fr-finess fr-fuel`, a new list a month) are put on the map
by `scripts/rebuild-sql.sh --sites` after the import.
Rebuilding a region keeps its extra data: it's saved to `data/sources/extra/` before the
database is wiped and put back afterwards, without downloading it again. The raw
downloads are kept too (`data/sources/extra/agence-ore/`), so importing again, or for
another French region, reuses them; `uv run --project scripts scripts/extra_data.py import --refresh`
downloads them again.
To do it on an existing database:

```bash
uv run --project scripts scripts/extra_data.py list      # sources that cover your region, and their size
uv run --project scripts scripts/extra_data.py import    # import them (re-running replaces, never duplicates)
uv run --project scripts scripts/extra_data.py remove fr-agence-ore   # its kept lines and tile file too
docker compose up -d --force-recreate tegola   # drop tiles cached before the import
```

All of France is 19.9 million features and took about 2 h 20 min to download (their
server is slow). A French region is a few minutes per département. The lines and gas
pipes (19 million in France) aren't kept in the database: once imported, each
dataset is written, compressed, to `data/local/extra/agence-ore/` (1.1 GB
for France) and the map draws them from a tile file made from those,
`data/map/offline-maps/fr-agence-ore.pmtiles` (970 MB, zoom 10 to 14, 5 minutes, by
tippecanoe in Docker; served by the backend); the substations, biomethane points and
ICPE sites stay in the database (searched). A failed refresh keeps the previous copy
of the datasets it didn't get to. Exports carry the database's extra data, and a
copy of `data/map/` the lines' tile file; the kept files stay on this computer, so a
copy shows the lines but can't deduplicate them again. Lines and substations
OpenStreetMap already has are left out (the OSM ones are shown); after a rebuild with
newer OpenStreetMap, run `uv run --project scripts scripts/extra_data.py dedupe`
(it reads the kept lines back, deduplicates them and makes the tile file again).

---

## My layers

**Sharing:** a layer is yours when you make it. **"Share…"** in its menu (⋯) lets you
give each other account **Can view** (read-only) or **Can change** (its items, name,
colour). Only you can lock, share or delete it. A layer shared with you shows 👥 (you
can change it) or 👁 (view only). Layers made before there were accounts are open to
everyone; an admin who shares one becomes its owner. A situation is seen only by
those who can see all the layers it covers (the ones shown when it was made).

**Sharing with another computer** that has its own copy of the app, without a server.
(If the two can always reach each other, it's simpler to open the first one's address on
the second and log in.) Once, on both, as an admin:

1. The two linked screens under the list → **Other computers**. Give this one a name,
   **Copy its link text**, send it by any means, and paste the other's under *Linked
   computers* → **Link it**.
2. Compare the code both show, by phone for instance, then **The codes are the same**.
   Different: someone changed the text on its way; end the link.

Then a layer's **Share…** lists the computer under the accounts: **Can view** or **Can
change**. There, the button lights up and the layer waits to be accepted; it belongs to
whoever accepts it. After that:

- **By file:** *Save a file for it*, take it there by stick or mail, *Open a file from
  another computer…*. It holds only what the other doesn't have yet, encrypted for it
  alone; opening one twice, or an old one, does no harm.
- **By network:** give one of the two its **Address**, as typed in a browser
  (`https://192.168.1.20:8800`), before copying its text, or later on the other side. One
  is enough. Changes then go both ways as they're saved, and catch up within half a minute
  when the network is back. Between two places, through a VPN with no central server, such
  as WireGuard or Yggdrasil: the address is the one the VPN gives.

**Both changed the same thing while apart:** the later stays on both, and a bar at the
bottom of the map says so: both values, who wrote them, and *Put the other back*. An item
deleted on one side and changed on the other is kept, and to check. Situations, folders,
locks and accounts aren't sent. Keep both clocks right: they say which change is later.

The **My layers** button (top right, the stacked-layers icon with a red dot) turns
on the My layers workspace; click it again to close it. It has two parts:

- **The sidebar on the left**, under the search box: a search box (items, and
  layers and folders by name) and filters (hostile, friend, planned, units...), then
  your layers, optionally in **folders**: **+ New folder** under the list (type its
  name), then drag layers onto it, or ⋯ → Move to folder. **Drag a layer above or
  below another** to reorder them: the top one is drawn on top. Double-click a name
  to rename it (Enter keeps it, Esc doesn't); a new layer's name is ready to type.
  While placing a marker, symbol, picture or range rings, **Shift + click** places
  one and keeps the tool on, to place several (a plain click places the last).
  While placing a marker, symbol or picture, **Shift + scroll** makes it bigger or
  smaller; while drawing an arrow, wider or narrower (plain scrolling still zooms).
  The same works on an item already on the map: select it, then Shift + scroll. It's
  kept as one change once you stop scrolling (one undo takes it back).
  Folders fold to one line; their ◉ shows or hides all their layers, 🔒 locks those
  that are yours, + makes a new layer in it, ✎ renames it. ⋯ → Zoom to its items
  frames a layer. A long layer shows its first 200 items, then "Show the other…".
  Tab moves through the list, Enter opens a layer or selects an item. Folders and
  the order are yours: someone you share a layer with orders and files it their own
  way. They, the layers hidden, what's folded, the layer you draw into and your
  favourite symbols follow your account to any computer.
  **Measuring** is in My layers' toolbar: 📏 a distance (each leg's length and
  bearing, the total, marks along it like a ruler, finer as you zoom in, down to
  10 m), ⬠ an area, ◎ range rings (their distances on the ring's card), 👁 a line
  of sight (key I: click where you stand, then what you want to see; the line turns
  green where it passes over everything, yellow where only trees rise above it (a
  signal may still get through, a gap may show the target) and red where the ground
  or a building does; a ringed mark where the target is first hidden says by what,
  "Ground", "Building 12 m"; its card says whether the target is seen ("Hidden by the
  ground 493 m away (137 m above the line)", "Through trees 475 m away: may be seen
  (trees taken as 15 m)"); **Open the profile** (on the card, or first in its
  right-click menu) opens a large panel on the right, the
  line on the map on the left: there the heights of your eyes, of the target, of trees
  and of buildings OpenStreetMap gives no height for (15 m and 5 m at first: the map
  has no tree heights, most buildings none), and the chart, turned so the line of
  sight is level: what rises above it shows at once, and the far ground bends away
  with the Earth's curvature; point at the chart and a dot shows that place on the
  map. With debug on (Settings), the panel also shows the answer's raw numbers,
  checked against themselves (✓ or ✗), and copies it as JSON. Only its two points
  can be dragged (not the line as a whole); moving one asks again when you let go, the open profile following (a spinner while it's worked
  out). Trees and buildings are added only in
  France, where the terrain is bare ground (elsewhere it already holds them), not
  within 30 m of either end; one sample per terrain pixel (a 92 km line: about
  14 600, a few seconds); the Earth's curvature counted, as GDAL's viewshed; needs
  the terrain and the background map). Click
  points; double-click or Enter to finish; right-click starts again. A measurement
  is saved and shared like any item; drag its points to change it, or type a leg's
  length on its card (the following legs keep theirs), and lock it with the padlock in its card's title bar
  so it stays as it is. Click an area's first point (or double-click, or Enter) to
  close it; its outline can't cross itself. Bearings from true, magnetic (compass) or grid
  north: in the list's settings.
  A **radio** chosen in a line of sight's open profile adds the signal at the other end, and on the chart
  the zone to keep clear.
  **Radio range** (key W): click where the radio is, choose its kind on its card (or
  "Other" and its figures); the ground it reaches is coloured in three strengths, hatched
  where it's heard only by way of a tall building (point there: which one). A minute the
  first time in an area, seconds after. Select several radios (Shift + click) to see only
  the ground they all reach.
  **Import a file…** under the list puts a GeoJSON, KML or GPX file in a new layer;
  Until it's sent, what you import or draw is kept in this browser (big files too:
  if it ever can't be, the panel says so).
  **Export…** saves the layers shown as one (⋯ → Export as: one layer). GPX keeps
  only points and lines; KML and GeoJSON exported here come back with their symbols. Each layer: ◉ show/hide, 🔒 lock (its
  items can't be changed or moved), colour, its items (click the name), ⋯ to draw
  into it, rename, move to a folder or delete. Items show their symbol and a status
  line; drag one onto another layer to move it. Under
  "Labels and name": how much of the labels the map shows, and the name your
  changes are saved under. Clicking an item selects it and moves the map to it. Below the
  layers is the **details** area: the selected item's card, or the details of any
  map feature you click (the last thing clicked).
- **The toolbar at the top of the map**: six tool buttons (Select, Symbol, Graphic,
  Draw, Copy, Measure; Draw and Measure each hold several tools: the button repeats
  the one used last, its small ▾ lists the others with their keys); undo, redo,
  history; then the layer new things go into (after the ✎), who else is there
  (their initials), whether your changes are saved, and **Draft** (see "Working at the
  same time"). Each tool has a key:

| Key | Tool |
|---|---|
| V | Select and move |
| S | Symbol: military and emergency symbols (the ones ODIN uses). A picker opens under the toolbar: search at the top, on one line under it the identity (friend / hostile / neutral / unknown frames), the echelon and marks (HQ, task force, dummy) every unit you place gets, and Planned, the categories in a column on the left (first your favourites, ☆ on any symbol, and recently used; while searching, how many match in each) and the symbols on the right. |
| A | Arrow or graphic: axes, attacks, phase lines, areas, obstacles, tasks such as block or breach. Some exist in two versions (Block as a task or an obstacle, Main attack as an axis or a direction): a button for each under the name; the lit one is what a click on the picture draws |
| L / R | Line / area: click points, double-click or Enter to finish |
| M | Marker |
| P | Picture: your own image or icon |
| C | Copy from the map: power lines, substations, sites, buildings... (click one, or **Shift + drag** a box to copy everything in it); not the background map's roads or contours (a copy of them couldn't be renamed on the map); copies are drawn like the originals and still shown when you hide the grid; a building keeps its shape (no handles, can't be dragged), goes under **Buildings** in the list, takes its number as its name ("STR-NEU-12") and shows its name on the map, and keeps its floor plan when it has one: its card offers its floors (a chip each, clicked again to hide it), drawn from the copy itself |
| T | Set statuses: click pylons, substations, sites, buildings... (again: take one out) or **Shift + drag** a box, then choose one status for all of them (working, threatened, damaged, destroyed), or remove theirs; what's picked is listed by kind, a click takes a kind out. **Shift + click** on a thing of the map starts it, no tool needed. Not lines: mark their pylons |

**Notes on the map's things:** click a site, a building, a substation or a pylon and write
in *Note*, in its details (*Status and note in My layers*). It goes into the layer chosen
there, so whoever sees the layer reads it; empty it to take it off. On the map it's a sheet
of paper beside the thing (hover: its first lines; click: its card). *Data layers → My
layers → Notes* hides them all.

Esc stops a tool. **Ctrl+Z** undoes the last change and **Ctrl+Shift+Z** redoes
it. A change already sent isn't removed from the server: undoing it is a new change that
puts back only what that change did (a move, a name...); what others changed since stays
(the history keeps everything).

**Arrows** (axis of advance, main or supporting attack...) are drawn like a line:
click where the arrow starts, along its path, and double-click where it points to.
Drag the **handle** at the arrowhead's corner to make it wider or narrower
(only the width changes, so it stays a proper arrow), and the points of its path to
move or bend it. Arrows drawn the old way (four free points) are turned into paths
the next time the map is opened, keeping their width (a change each).

**The item card** (click one of your items):

- the title bar: its name (or what it is), what it is and its layer, and a padlock
  to lock it (🔓 unlocked, 🔒 locked: it can't be changed, moved or deleted, and its
  points and handles aren't shown on the map);
- one form, a label and a control per row: its name; its identity, status (present,
  planned), condition (fully capable, damaged, destroyed, full to capacity), how a
  graphic is drawn, echelon, mobility, each a dropdown; HQ, task force and dummy as
  tick boxes; the details that matter for its kind (for a unit: higher formation and
  when it was seen). A speed, distance or altitude has its unit beside it (km/h, kn,
  mph; m, km, nm; m, ft: changing the unit doesn't convert the number), a direction
  degrees or mils (converted); the unit you chose last is kept. A number outside
  what's allowed (a negative speed, a direction past 360°) is outlined in red and not
  kept. A date reads in words ("30 Oct 12:00 · 2 h ago"): click it to change it;
  dates aren't written on the map. **+ Add detail…** adds others (type, quantity,
  direction, speed, rating...); × removes one added by mistake. Each label's tooltip
  says what it is;
- notes (yours, never on the map), its size with **Reset size** (change it on the
  map: Shift + scroll, or its handle), its colour, and at the bottom its layer,
  Duplicate, Delete.

**Several at once:** Shift-click items on the map or in the list; the details then
show one card for all of them (identity, planned / present, move, delete), and each
change to them is one undo step.

**Symbols to scale** (a layer's right-click menu): its symbols, markers and pictures
drawn as on a paper map at a scale you choose on a slider of fixed steps (1:5 000 to
1:500 000; switched on, it starts at the step nearest the map's scale): they shrink
as you zoom out and grow as you zoom in (to 8 times their size); zoomed out past a
quarter of their size they become small dots of their identity's colour. Off at
first (the slider's left end: the same size at every zoom); the setting is the
layer's, saved and shared with it.

On the map or in the list: **right-click** an item for its menu (identity,
planned / present, rename, duplicate, copy, move to another layer, lock, delete); on
the map, hover an item to see what it is;
**double-click** it to rename it; **Ctrl+C / Ctrl+V** copy it and paste it where
the pointer is. Drag a symbol to move it; drag the round handle at a picture's,
symbol's or marker's corner to resize it.

**Working at the same time:** there's no Save. A change is sent when it's finished (the
mouse released, a field left) and those who share the layer see it at once. The toolbar
says *Saved*, *Sending…* or *Offline: 3 changes waiting*: those stay in your browser and go
when the connection is back.

- **Draft** (at the toolbar's end) keeps your changes yours until **Publish** (or Ctrl+S);
  **Discard** forgets them.
- **Two people changing the same thing:** different fields are both kept; on the same field
  the last one wins, and the other gets a line with **Put mine back**. What waited (a draft,
  offline) is asked about, side by side.
- **Who's there:** the others with My layers open are initials in the toolbar, and what
  they've selected is outlined in their colour with their name. Nothing is locked.
- **Show the others this place** (right-click on the map, when someone's there): it flashes
  on their maps.

**The past** (the toolbar's clock): a bar at the bottom of the map, and the map and the
list as they were, read-only.

- **The slider goes by time**, its quiet hours shortened to half an hour. ◀ ▶ (or ← →) go
  from one piece of work to the next: one person's changes, less than two minutes apart
  ("Alex: 12 changes in Units"). ▸ goes change by change.
- **The eyes in the list** hide layers for that look only: your live map isn't touched.
- **Situations** are moments given a name ("Morning brief"), flags on the slider: **Name this
  moment…** makes one of the layers shown, wherever you are on the bar; a click on a flag goes
  there and shows its layers. Named from the calendar's bar, one keeps the moment of the items'
  dates too ("The plan at H+6").
- A flag's right-click menu renames or removes it (its author, or an owner of its layers).
  Nothing is deleted: **Situations ▾** lists them all, and brings back the removed ones.
- **Put it back as it was here**, in the right-click menu of an item (map or list) or a layer:
  done by new changes on today's layers, so the others see it and Ctrl+Z takes it back. A
  layer put back loses the items made in it since: it says how many first.

Rebuilding or importing a region keeps your layers and their history.

**Credits:** military symbols by [@syncpoint/signs](https://github.com/syncpoint/signs)
(as in ODIN), tactical graphics by the C5ISR renderer (mil-sym-ts), both MIL-STD-2525C.
Graphics are drawn in their identity's colours (hostile red...): they have no colour
of their own to set.


## AI models on the map

A program that runs an AI model (Open WebUI, Claude Code) can look things up on the map and work in your
layers. The person among the buttons → **AI access…**: name the program, **Get a key**, and paste what the window
shows into the program. The key is shown once; **New key** replaces it, **Remove** ends the access.

- **What it may do** is ticked for each: read (on at first), change layers, delete items.
- **It sees only the layers you share with it** (*Share…* in a layer's menu, where it's listed with the other
  accounts), to view or to modify. A layer it makes is yours too.
- **What it changes** carries its name in the history and can be put back. It can't delete a layer, share one, or
  touch accounts and downloads.
- **What a model reads goes where it runs:** a local one's stays here, Claude's goes to Anthropic.
- It only answers on this computer (`http://127.0.0.1:8001/mcp`; from a container,
  `http://host.containers.internal:8001/mcp`).

Its tools: `find` (as the search box), `around` (what's near a point, or in a commune or département), `details`,
`terrain` (altitude, line of sight), `my_layers`, `change_layers`, `show` (points at a place on your open map).

## Updating the data

Re-run `bash scripts/build-region.sh` and pick the region. It reuses your download
unless you choose the newer extract (or pass `--refresh`). Then
`uv run --project scripts scripts/fetch_images.py` picks up new Wikidata IDs.

---

## Troubleshooting

**A step seems stuck.** Long steps show a timer. The longest are downloading, the
osmium filter (it reads the whole file) and the imposm import. If the per-country
stats step takes more than a minute, check you're on the current
`schema/fork/local-stats.sql`: the production query took 14+ minutes on Russia.

**"The app already seems to be running", but it isn't working.** Something else is
on port 8001 or 5173, e.g. a backend you started by hand. Stop it, or use it.

**Search finds nothing / the country pages return 500.** The EEZ boundaries weren't
imported. Re-run `build-region.sh` with the zip in `data/`.

**Place search doesn't find towns.** Places come from the database built after this
feature was added; rebuild the region (or import a newer export) once. Only places
in the built region are found.

**The backend returns errors right after a rebuild.** A backend running on the host
reconnects on its own now; if you're on an old checkout, restart it. The Docker
backend is restarted by `start.sh`.

**The new terminal window can't find `npm` or `uv`.** The script passes its own
`PATH` to the window; make sure the tools are on the `PATH` of the shell you run the
script from.

**Fedora / SELinux "permission denied" in containers.** Mounts use the `:z` label.
If you add your own mounts, add `:z` too.

**"Docker is installed but not running".** Start Docker
(`sudo systemctl start docker`) and make sure your user can run `docker ps`.

**Not enough disk space.** Docker keeps its data in `/var/lib/docker` by default,
often on the system disk. The script shows the estimate before starting. Downloads
(`data/sources/osm/`) and filtered files (`data/cache/osm/`) are reused, so after freeing space just re-run.
The scripts remove the project's old images after each build, and keep Docker's
build cache under 5 GB. On a **btrfs** system disk (Fedora's default) the database
can stop with "No space left on device" while `df` still shows free space: btrfs has
handed out all its space to file contents, and its metadata can't grow. Check with
`btrfs filesystem usage /` ("Device unallocated" near 0); fix with
`sudo btrfs balance start -dusage=20 /` (packs half-empty chunks, giving their space
back), then `docker compose restart db`.

