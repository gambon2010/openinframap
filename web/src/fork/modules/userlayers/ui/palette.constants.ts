// Fork: the symbol and graphic picker (palette.tsx): its constants and tables.
import type { UnitModifiers } from '../model/sidc.ts'

export const AFFILIATIONS: [string, string][] = [
  ['F', 'Friend'],
  ['H', 'Hostile'],
  ['N', 'Neutral'],
  ['U', 'Unknown']
]

export const MAX_RESULTS = 150

/** A graphic's picture in the picker and the list, by its shape (line, area, shape
 * from points): an icon of ui/tool-icons.tsx. */
export const GEOMETRY_ICONS: Record<string, string> = {
  L: 'line',
  A: 'area',
  M: 'graphic'
}

/** No echelon and no marks: a unit as the catalogue has it. */
export const NO_MARKS: UnitModifiers = { echelon: '-', hq: false, taskForce: false, feint: false }
