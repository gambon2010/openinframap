# Style

How the application looks: its panels and controls, and what it draws on the map.
Every new panel, button or map layer follows this; a change to the look changes
this file first. The values live in code (named below): this file says which to
use, not their numbers twice.

## Principles

- **Quiet by default, clear when chosen.** The map and panels stay light and
  calm; what the person picked (a tick, a selected line, a tool on) stands out.
- **Say it as a person would.** Titles are names people use ("A35 – Autoroute
  des Cigognes", "Tram B", "Building"), never a layer id, a tag key or a data
  source. Raw data (properties, layer ids, sources) shows only with debug on,
  under a "Debug info" heading (`modules/debug`).
- **One look for one thing.** Every panel, button, list and highlight comes from
  the shared pieces below; nothing styled locally to look nearly the same.

## Panels and controls

The reference is My layers (`modules/userlayers/ui`); the shared pieces are in
`fork/ui/`.

- **Colours and sizes:** the tokens in `web/src/index.css` (`--oim-content-background`,
  `--oim-light-grey`, `--oim-grey`, `--oim-text-color`, `--oim-text-color-light`,
  `--oim-radius-large`, `--oim-radius-small`, `--oim-drop-shadow`), and the fork's
  own where upstream has none (`ui/panel.css`): `--oim-error`, `--oim-success`,
  `--oim-link`, `--oim-warning-background`, `--oim-on-background`, and for the dark overlays
  (the tooltip, the debug box: dark, as tooltips are) `--oim-overlay-background`,
  `--oim-overlay-text`, `--oim-overlay-accent`. No other colours, greys, radii or
  shadows in panels and controls.
- **A panel:** `<Panel>` (`ui/panel.tsx`) for docked and floating panels. The
  left column's side panels (`ui/details.tsx`) match it (`ui/details.css`): white
  body, large radius, drop shadow, 330–340 px wide, scrolling inside.
- **Title bar:** light grey (`--oim-light-grey`), the title bold at 1.05 rem,
  flat square buttons at its right end (close ×, minimise –), grey on hover. No
  coloured headers (upstream's green popup header is overridden).
- **Body:** 6–10 px padding; sections titled at 0.95 rem with a thin grey rule
  under them.
- **Values:** label and value rows, the label in the light text colour, no boxes
  or striped backgrounds; only rows a person needs.
- **Buttons:** small, bordered, square-ish: `.oim-ul-button` (the details panel's
  `.oim-button` is given the same look). A main action is `.primary` (`--oim-primary`, the one blue, also for drop targets).
  Disabled at half opacity.
- **Several things each on or off, in a row** (a unit's HQ, task force, dummy;
  the list's filters, a building's floors): chips (`ui/chip.tsx`, `.oim-chip`), lit
  when on, not tick boxes.
- **Chosen, on, selected:** class `oim-on`, the map selection's yellow background
  (`ui/panel.css`); the size and border never change, so nothing moves. The map's
  buttons when their panel is open: `oim-pressed`.
- **A form** (My layers' item card, the directory's filters; `ui/form.tsx`): one row per thing, a label in
  the light text colour on the left (one column width), its control filling the
  rest, a × at the end of what can be removed (`.oim-form-row`, `FormRow`), the
  label's tooltip saying what it is. Every choice is a dropdown (an identity's lines
  begin with its frame as an emoji: dropdown lines hold text only), on/off things
  tick boxes, all controls one height and one border, no folded sections; a value
  with a unit has the unit's dropdown beside it; a value not allowed is outlined in
  the error red, its tooltip saying why (`.oim-form-invalid`). A locked item is
  highlighted without its handles; the padlock is part of the title bar. The title bar says
  what the thing is, as every panel's; no picture of something already on the map,
  no hint saying what everyone knows (dragging).
- **Right-click menus:** the shared context menu (`ui/context-menu.tsx`) everywhere.
  In a list it has no title (the row says what it's for); on the map it starts with
  the thing's name. An item's menu is the same on the map and in the list.
- **Military graphics** are drawn in their identity's colours (the renderer's:
  hostile red, friend black...), never in a colour of their own.
- **Toolbar icons:** line icons in `ui/icons.tsx`'s style (24-unit outlines, 2 wide,
  round ends, the text's colour; My layers' in `ui/tool-icons.tsx`), no emoji or
  unicode shapes; tools that belong together share one button with a small ▾ (the
  shared context menu listing them with their keys).
- **Pickers** (the symbol picker): search at the top, its options under it, the
  categories in a column on the left and the choices on the right as equal tiles (the
  picture, its name under it); no hint text, no credits, no tooltip repeating a name
  written on screen.
- **Saved or not** (My layers' toolbar): a word in the light text colour, never a button
  or an icon; *Draft* beside it, lit when on, brings Publish (the main action) and Discard.
- **The others there:** each account a colour (`model/people.ts`: eight, dark enough for
  white text, none the selection's yellow), the same for everyone: their initials in a
  disc in the toolbar, a 4-pixel outline and their name round what they've selected, under
  your own yellow one; the place they point at a dot with spreading rings.
- **What someone else just did to your work** is a line at the bottom of the map, gone
  after 15 seconds, with a button to undo it; never a window (it would stop the work).
- **A bar for time** (the edits' history, the items' dates): at the bottom of the map, one
  at a time: ◀ play ▶|, a slider, what it is and × at the end; a line under it says what
  changes there. ← and → step. What isn't there at the moment shown is off the map and at
  half opacity in the list.
- **Satellite images by date** (`modules/satellite-dates`): a docked panel; the days are equal
  tiles (picture, date under it), three to a row, lit when chosen or shown. On the map the
  chosen square is outlined in the selection's yellow, the saved ones in blue; two days
  compared are split by a white line with a handle. The bar for time is `ui/time-bar.tsx`,
  shared with My layers, and stands beside a docked panel, not over it.
- **Questions** before what can't be undone (deleting, discarding): a window in the
  middle of the screen (`ui/ask.tsx`), never the browser's own boxes (confirm, prompt, alert); its buttons
  say what each does, the main one last. Windows opened once: `showModal`.
- **No emoji in the interface:** My layers' pictures (the list, the menus, the
  padlock) are `ui/tool-icons.tsx`'s line icons, identities their frames
  (`ui/identity-icons.tsx`); a choice that needs pictures is a button opening the
  shared menu (`IdentityChoice`), a plain dropdown says things in words ("(locked)").
- **Hints and notes:** 0.85 rem in the light text colour (`.oim-ul-hint`).
- **Where data comes from** (a source, its licence, when it was updated): only in a
  thing's debug info (Settings → Debug), never in its details (`SOURCE_NOTE`,
  `ui/details.tsx`), written there like a hint.
- **Each key row its own icon and colour:** the key hides by icon and colour, and
  remembers it in the browser; a new layer reusing another row's icon is hidden with
  it (the oil and gas facilities had the fuel depots' icon: hidden while that row
  was unticked).
- **A kind in a colour of its own within its category** (disused military and former
  airfields, grey among the military's green) is grouped apart zoomed out, in discs
  of its colour (`GROUP_COLOURS`, `KIND_GROUPS`, `site_group` in `site-points.sql`), so its
  discs never hide in the category's.
- **A kind with no key row of its own** (closed airfields, a grey icon) is shown and
  hidden by another kind's row (the open airfields': `KEY_ROW_OF`); that row hides
  both icons (a hide spec of several icons), so one thing has one tick box.
- **A military base's parts** (`modules/sites/parts.ts`, `schema/fork/site-parts.sql`):
  the base alone has its icon and label; zoomed out its parts aren't drawn nor counted
  in the discs, and its details count them ("118 × Bunker, 3 × Barracks building").
  From zoom 15, a part that is a building (tagged one, or a bunker, casemate, cupola,
  barracks, office, small ammunition magazine... mapped as military only) is drawn as
  a building, the background map's roof colour with a dark outline, see-through over
  imagery, raised in 3D; unnamed, even of another kind than its base (a camp's
  barracks blocks). A part of another kind that isn't an unnamed building (a range in
  a camp, a named station) is drawn as any site, its own marking kept. One mapped as
  a point: a small disc ringed in the military's green; the rest: a thin dashed green
  outline; none with an icon. Its details are titled with what it is ("Bunker") and
  say whose part it is, and its kind. Buildings of one kind standing together with no
  military area mapped around them (a forest's magazines; a strongpoint's bunkers,
  grey as disused sites are) get a base made for them: their hull, titled by its
  kind.
- **Something waiting that holds nothing up** (two computers' changes to check, a layer
  offered) starts as a bar or a lit button, never an open window; the window that opens has
  the conflicts' look (`conflicts.css`): what stayed in blue, the other in orange.
- **A line of sight's colours, on the map and its profile:** green clear, yellow
  through trees, red blocked; a yellow or red stretch is never drawn shorter than 8
  pixels (`NOTICEABLE_PIXELS`, widened about its middle, drawn on top), so a short
  break shows at a glance.
- **A line of sight's profile** (`userlayers/measure/sight-panel.tsx`, `sight-chart.tsx`):
  a split screen: the panel a bubble over the right half (the shared panel chrome,
  rounded, shadowed), clear of the toolbar, the map's buttons and the credits; the map
  on the left fitted to the line clear of the left column's panels (the line is My
  layers' own drawing: hidden with its layer, like everything of a hidden layer, the
  selection's handles too). While a new answer is asked, the last chart fades under
  the shared spinner (`.oim-spinner`, ui/panel.css: a small turning ring before
  "Looking at the terrain…"; the card shows it too). The line's card holds only its answer and the button; its heights are
  set in the panel, in a row of small fields above the chart. The chart is turned so
  the eye's line is level at 0 (heights "+50 m", "−20 m" from it): the ground in the
  light grey of panels with a darker grey top, buildings grey and woods green
  standing on it, the eye's line dashed, green where it passes over everything,
  yellow where only trees rise above it, red where the ground or a building does
  (the success, caution and error colours, `--oim-caution` a deep amber apart from
  the selection's yellow; as the line on the map), a red ring "Hidden from here", heights and distances on light grid
  lines; the pointer's place a white dot ringed in black, on the chart
  and on the map (unlike the selection's yellow). On the map the line's mark where
  it's hidden: a white disc ringed in the error red, labelled with what hides it.
- **A link to a page kept on this computer** (a wiki's): its icon has a small green dot, and its
  tooltip says so. Without the dot it goes online.
- **A radio's reach** (`userlayers/radio/`): three purples from pale (at the limit) to dark
  (strong), apart from the statuses' and the line of sight's green, yellow and red;
  see-through, over the background map and its light roads, under the data and the names.
  Three steps, never a smooth scale: the formula is several decibels out. What's heard only by
  way of a tall building is hatched in the pale one; with the radio selected, pointing there
  marks the building. Its card's key has the same colours with the ground each covers.
  Several radios selected: a choice shows only the ground all of them reach.
- **A kind listed under two categories** (military airfields: Transport and Military)
  has one tick box in both sections, ticked alike, and keeps its own category's icon
  and colour (green under Transport too); both categories' layers draw it, so hiding
  either still shows it, and it's never grouped (the other category's discs wouldn't
  show it). Its fill is drawn once, its outline by both (`shared_kinds`).
- **Icons:** one set of line icons (`ui/icons.tsx`: 24-unit outlines, 2 wide, round
  ends, in the text's colour), one picture per button, never a near-copy of another
  button's (Data layers a stack, My layers a pencil) nor a decoration added to tell
  two apart.
- **The map's buttons (top right):** in groups with a gap between: the view (zoom,
  3D), what's on the map (Data layers, My layers, companies and people, satellite), then print, Settings and
  your account (`ui/panel.css`, by order). A mode is a button pressed, not a setting.
- **Text:** the page font (`--oim-font-family`); monospace only for raw data
  (debug) and coordinates.

## The map

The background map is the high-contrast one (`map-sources/palette`): each kind of
area its own pale shade. On it the fork draws its own roads, railways, trams and
metro (`modules/roads`), the same at every zoom over the map and imagery.

- **Two looks per kind** (`roads.constants.ts`, `Looks`): *light* over the map
  while its Data layers entry is unticked (roads white with a grey edge), *bold*
  once ticked (colours by importance). Over imagery only the ticked ones, bold.
  Railways and trams unticked show the background map's own instead.
- **Roads by importance (bold):** motorways orange, trunk roads amber, primary
  yellow, secondary pale yellow, tertiary and smaller white, paths grey; a dark
  edge around each. Widths follow the background map's, never thinner than a
  minimum per kind.
- **Railways:** a dark line with white dashes, a near-black outline; one line
  where tracks run close (zoomed out). Never white outlines. Narrow-gauge and tourist
  lines look the same.
- **Trams and metro:** each line in its own colour (its route's, else one fixed
  per letter), side by side in lanes where lines share a track (LOOM), with a
  dark outline around the bundle.
- **Tunnels:** the same line, see-through (`TUNNEL_OPACITY`), at the same level
  as above ground; trams' tunnels keep a full outline. Never dotted.
- **Switching layers fades:** a data layer ticked fades in, unticked fades out
  (`ui/fade.ts`, 300 ms, MapLibre's paint transition); never a jump.
- **Hand-overs at the tile switch:** a zoom's vector tiles show from half a zoom
  before it, so a layer handing over to another (zoomed out to close in) does it
  there (`core/tile-zooms.ts`), or neither draws for half a zoom. Checked for the
  whole style (`handovers.test.ts`).
- **Ends and joins:** round caps and joins, so pieces meet without gaps.
- **Order:** tunnels, then roads from the smallest up, railways, trams, borders;
  bold layers over light ones; a highlight over everything of its kind.
- **Highlight (what was clicked):** the yellow glow (`ui/highlight.ts`,
  `#ffd400`), the thing itself redrawn over it in its own colour; a tram line
  highlighted whole, its stops as white dots with a dark ring; a street, road or
  railway whole (the piece clicked at once, the rest as it comes); a contour line as far
  as the map shows it, further as the map moves.
- **Labels:** dark text with a thin white halo (about 1.5 px), never a wide
  blurred one (it shows as a white box); over imagery white text on a dark halo.
  A label for something picked goes on top of every other label.
- **One thing, one place:** a real place has one sign. What makes, moves or stores what
  runs in a network is infrastructure (fuel and gas tanks: Oil & Natural Gas; dams:
  Water); places people go to or depend on are Critical sites. A feature two layers know
  is drawn by its home, and by the other only while the home is switched off (a dam that
  is a power plant: Power's). What stands inside a plant (tanks, silos) is a line in its
  card. A register's entry is about a place, in that place's card; it has a dot only when
  no layer that is on shows the place. Things of one kind look alike whichever layer draws
  them (oil and gas facilities in the fuel depots' colour and icon). What isn't known is
  said, not guessed: a tank that doesn't say what it holds is hollow, off at first. An
  official list's entry the map doesn't have gets a sign only when it's sure; in doubt, only
  the search finds it, marked so. A value two sources give differently is shown twice, each
  with its source.
- **Shelters** (`modules/sites/shelters.ts`): one glyph (a bed), a ring colour and a key row a
  type; a shelter of several types is drawn while any of them is ticked.
- **Hill shading** (`modules/terrain`, Data layers → Terrain → Hill shading, on at
  first): MapLibre's `hillshade` from the terrain's elevations, light from the
  north-west (several directions blended, so slopes away from it don't go flat),
  soft warm-grey shadows and faint highlights, see-through. The light stands at 30°, where
  flat ground keeps its own colour: no edge shows in the sea where the terrain ends. Over the map it lies on
  the land cover and water, under roads, buildings, labels and all data. Over
  imagery right above the photos, shadows only, lit from the south-south-east like
  the midday sun in the photos (no highlights: white ones laid a milky veil on the
  forests; light from the north-west put shadows where the photos have sun). Zoomed in past 13 it's as smooth as at
  13 (the terrain's finest).
- **Contour lines** (`modules/terrain`, Data layers → Terrain → Contour lines, off at
  first), as on US military maps (FM 3-25.26), in the USGS's US Topo browns: every
  fifth line an *index contour*, heavier, its height in metres written along it in
  dark brown on a thin white halo; the four between thin *intermediate contours*;
  *supplementary contours* at half the interval, dashed, on level ground only (from
  zoom 12); *depression contours* (closed round lower ground) with short ticks on
  their downhill side. The interval follows the maps' scales: 100 m at zooms 9–10,
  50 m at 11, 20 m at 12–13, 10 m from 14 (made in the backend). They're drawn on
  top of everything (the owner's choice: under the background map's buildings every
  line in a town was cut into pieces); over imagery the lines a lighter brown, the
  heights as over the map. From zoom 9
  (nothing further out). The entry unfolds into a tick box per part (index lines,
  their heights, intermediate, supplementary, depression ticks), so the parts not
  needed can be hidden.
- **Leave out clutter the original map leaves out:** small pieces with no name
  that read as noise at that zoom are not drawn (stand lead-ins at airports,
  sidings and depots until asked for).

- **Building interiors** (`modules/indoor`, indoor.constants.ts): what has a floor
  plan violet over the building, outlined, while building outlines are shown
  (underground places outside any building the same, dashed); a floor drawn when
  chosen in the building's details, over an opaque cover hiding the map under the
  building: rooms in a light warm grey, corridors and open areas lighter, walls and
  outlines dark grey, room names in the label style (`core/floor-plan.ts`: the same
  for a building copied into My layers, from its card, its fill dropped while a floor
  shows; your items stay above it). What stands inside (shops,
  lifts) isn't drawn: it's listed in the details, by floor, a line each (its name,
  then what it is in grey).
- **Radio sites** (`modules/extra/radio.ts`, Data layers → Infrastructure → Radio
  sites (ANFR), off at first): a dot per support with a thin white ring, coloured by
  its most telling service, each colour one no other key row uses (radio networks
  and repeaters crimson, broadcasting purple, railway brown, maritime blue, aviation
  teal, radars amber, satellites indigo; radio links, mobile networks and the rest
  in greys). Those few services from zoom 8, larger and above the greys; the greys
  (most of the 93,000) from zoom 12. From zoom 14 the rarer ones carry their
  operators in the label style, 10 px, under the dot.
- **Landmarks** (`modules/landmarks`, Data layers → Landmarks, off at first): signs
  without a circle (a circle is a site), ringed in white, `web/src/icons/landmark_*.svg`:
  peaks (a triangle), volcanoes and passes brown; masts, towers, church towers, water
  towers and lighthouses, each its outline, dark slate; amateur repeaters raspberry, grey
  off the air (hidden at first). Under each its name and altitude, its height, or (from
  zoom 11) its callsigns. Zoomed out only what dominates: a peak from the zoom where
  it's the highest around (50 km at zoom 6, 20 at 8, 8 at 10, 3 at 11, all from 13),
  towers of 100 m from zoom 8, of 50 m from 10, passes from 12; where two peaks
  overlap, the highest is drawn; towers and repeaters, few, are never left out.
- **Depots** (`modules/depots`, Data layers → Critical sites → Depots and warehouses, off
  at first): a site's sign (a white circle ringed in a colour), a colour and a picture per
  use, `web/src/icons/depot_*.svg`; the unknown a grey question mark, a factory's own store
  hidden at first. Volumes of 300,000 m³ from zoom 6, 100,000 from 8, the rest of the register's from 10, the smaller depots from 11; signs
  that overlap give way to the largest up to zoom 11, then all show, and from 12 under each
  who is there, else its operator. Drawn over the ICPE register's dot of the same place.
- **Shops and services** (`modules/shops`, Data layers → Places, off at first): a site's sign, smaller
  (a white circle ringed in a colour), a colour per family (food shops green, eating and
  drinking orange, other shops blue, services violet, hotels teal, leisure pink) and a picture
  per trade, `web/src/icons/shop_*.svg`. From zoom 16 those people know (hours, website,
  brand), giving way where they overlap; names from 17; all from 18. Under the critical sites' signs.
- **Opening hours** (`ui/opening-hours.tsx`), one way in every card: *Open* in the success green or
  *Closed* in the error red, then what comes next; clicked, the week from today, today in
  bold. Not known is said so or shown as written, never as closed.
- **Building numbers** ("WIS-47", `modules/buildings/numbers.tsx`): in the map's
  label style (`text_paint`), 11 px, from zoom 16; where two would overlap, one waits
  for a closer zoom.
- **Symbols to scale** (a layer's option, `userlayers/map/scale.ts`): zoomed out past
  a quarter of their size, small dots of the frame's fill colour (MIL-STD-2525C's
  light cyan, red, green, yellow) ringed in black.

**Companies and people** (`modules/directory`, a panel docked beside the map's buttons;
the dock takes one panel at a time):
- The results are indigo (`FOUND_COLOUR`), a colour no other layer has: zoomed out, a circle with
  its count in white, larger with each ten times as many, never two over each other's
  numbers; closer, a dot each. Several at one address stay a circle with their count.
- A place INSEE only knows the town of is a hollow dot (white, ringed); one closed for good
  is grey.
- The area a search is kept to (around a point, inside an area) is a dashed indigo line.
- People are drawn the same way. Where they live only the town is known: a hollow dot or a
  circle at its town hall, never a dot that looks like a house.
- The panel's bottom always shows how many are found, and how many have no place; picked values are lit chips with a ×
  (`picker.tsx`), what's offered listed under the field. Closed, a chip under the search box
  says what's on the map.

**Statuses** (`userlayers/map/status-layers.ts`): the state's colour always comes with its
sign, never alone. Where something is wrong stands out over what it affects: a pin on
the pylon, over thin, quieter lines beside the power line, whose own colour (its
voltage) stays seen.

**Notes** (`note-layers.ts`): a pale yellow sheet of paper, up and left of what it's about,
a status's badge being up and right; a small dot of the same yellow below zoom 12.

## Checking a change

Look at it on the map at a zoomed-out, a middle and a close zoom, over the map
and over imagery, with its entry ticked and unticked; a panel open alongside My
layers to compare.
