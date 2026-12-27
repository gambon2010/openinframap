// Fork: how the directory's results are drawn (docs/STYLE.md, "Companies and people").
export const FOUND_COLOUR = '#3949ab'
/** Closed for good: the same, faded to grey. */
export const CLOSED_COLOUR = '#9e9e9e'
/** The tiles' layer, and the closest zoom they're made for, each place on its own from
 * there (web-backend directory/tiles.py: LAYER, PLACES_ZOOM). */
export const FOUND_TILES_LAYER = 'found'
export const FOUND_TILES_ZOOM = 15
/** The most results a CSV file holds (web-backend directory/pages.py MOST_IN_FILE), and
 * a page or a new layer of My layers (MOST_PER_PAGE). */
export const MOST_IN_FILE = 500_000
export const MOST_COPIED = 2000
/** Lines a page of the list has. */
export const PER_PAGE = 50
