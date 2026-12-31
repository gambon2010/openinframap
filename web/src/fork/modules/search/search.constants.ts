/** Upstream's search box (src/search/search.ts gives it these classes): its text, and
 * the row holding it (the "in view" chip goes in it). */
export const SEARCH_INPUT = '.oim-search-input'
export const SEARCH_CONTROL = '.oim-search-control'

/** Settings → Search's place in the Settings window (before Accounts, 90). */
export const SETTINGS_ORDER = 80

/** A picked street, river or commune: the map fitted to it, this far from the edges
 * (pixels), at most this close (a short street isn't shown at zoom 20). */
export const FIT_PADDING = 60
export const FIT_MAX_ZOOM = 17

/** Recent searches (recent.ts): this browser's storage key (the account's name after it), and how many are kept. */
export const RECENT_KEY = 'oim.search.recent'
export const RECENT_MAX = 10

/** "Only what's in view" (in-view.tsx): this browser's storage key. */
export const IN_VIEW_KEY = 'oim.search.in-view'

/** A kind near a place (web-backend search/nearby.py): how far, by default (km), and
 * the setting's storage key and bounds (settings.tsx). */
export const NEAR_KM_DEFAULT = 20
export const NEAR_KM_MIN = 1
export const NEAR_KM_MAX = 200
export const NEAR_KM_KEY = 'oim.search.near-km'

/** Closed companies in the results (web-backend search/companies.py): the setting's
 * storage key (settings.tsx); shown at first. */
export const CLOSED_COMPANIES_KEY = 'oim.search.closed-companies'
