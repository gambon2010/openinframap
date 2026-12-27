// Fork: the landmarks' sources, layers and kinds (docs/STYLE.md, "Landmarks").

/** Tegola's landmarks map (schema/fork/landmarks.sql) and its one layer. */
export const LANDMARKS_SOURCE = 'landmarks'
export const LANDMARKS_SOURCE_LAYER = 'landmark'
export const LANDMARKS_MIN_ZOOM = 6
/** The repeaters are extra data: Tegola's extra map (modules/extra has the source). */
export const REPEATERS_SOURCE = 'extra'
export const REPEATERS_SOURCE_LAYER = 'extra_repeater'
export const REPEATERS_MIN_ZOOM = 8

/** The Data layers entries, and the layers' ids each switches (words: every letter is
 * taken; they're in map addresses). */
export const PEAKS_SWITCHER_ID = 'peaks'
export const TOWERS_SWITCHER_ID = 'towers'
export const REPEATERS_SWITCHER_ID = 'repeaters'
export const PEAKS_LAYER = 'landmarks_peaks'
export const TOWERS_LAYER = 'landmarks_towers'
export const REPEATERS_LAYER = 'landmarks_repeaters'

/** landmarks.sql's kinds, in the key's order. */
export const HEIGHT_KINDS = ['peak', 'volcano', 'pass']
export const TOWER_KINDS = ['mast', 'tower', 'steeple', 'water_tower', 'lighthouse']

/** A kind's sign (web/src/icons/landmark_*.svg). */
export const iconOf = (kind: string) => `landmark_${kind}`
export const REPEATER_ICON = iconOf('repeater')
export const REPEATER_OFF_ICON = iconOf('repeater_off')
