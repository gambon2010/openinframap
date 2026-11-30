// A floor plan's look (core/floor-plan.ts), the map's interiors' and My layers' copied
// buildings' alike (docs/STYLE.md).

/** Under a floor shown: the map's light ground, opaque. */
export const COVER_COLOUR = 'hsl(40, 15%, 96%)'
/** A floor: rooms in the panels' light grey, corridors and open areas lighter, walls
 * and outlines dark grey. */
export const ROOM_COLOUR = 'hsl(35, 20%, 93%)'
export const OPEN_COLOUR = 'hsl(0, 0%, 98%)'
export const WALL_COLOUR = 'hsl(0, 0%, 30%)'
/** A floor shown (its cover, rooms, names) over everything else, labels (to 311) and
 * sites' icons (to 591) too: inside the building, only the plan shows. */
export const FLOOR_ZORDER = 600
