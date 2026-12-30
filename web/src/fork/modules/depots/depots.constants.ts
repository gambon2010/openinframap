// Fork: the depots' source, layer and uses (docs/STYLE.md, "Depots").

/** Tegola's depots map (schema/fork/depots.sql) and its one layer. */
export const DEPOTS_SOURCE = 'depots'
export const DEPOTS_SOURCE_LAYER = 'depot'
export const DEPOTS_MIN_ZOOM = 6

/** The Data layers entry and its map layer. */
export const DEPOTS_SWITCHER_ID = 'depots'
export const DEPOTS_LAYER = 'depots'

/** What a depot is used for (schema/fork/depot-uses.sql), in the key's order. */
export const USES = [
  'food',
  'food_cold',
  'drinks',
  'supermarket',
  'farming',
  'medical',
  'dangerous',
  'vehicles',
  'technology',
  'building',
  'home',
  'clothes',
  'paper',
  'parcels',
  'general',
  'unknown',
  'factory'
]
/** Over a thousand factories have their own store: unticked at first. */
export const HIDDEN_AT_FIRST = 'factory'

/** A use's sign (web/src/icons/depot_*.svg, made by scripts/make_site_icons.py). */
export const iconOf = (use: string) => `depot_${use}`
