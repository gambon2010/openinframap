// Fork: a status's badge (model/status.ts): a disc in its state's colour with a sign,
// so it doesn't rely on colour alone; "?" beside it when not confirmed, "≠" when
// another layer shown says something else. Drawn once, as SVG: on the map, in the
// list, on the buttons, in the key. On a pin for a pylon with something wrong.
import { STATE_COLOURS } from '../model/status.constants.ts'
import type { StatusState } from '../model/status.types.ts'

/** The badge's size at which its signs are drawn (its own units). */
const UNITS = 32

const SIGNS: Record<StatusState, string> = {
  working: '<path d="M10 16.5l4 4 8-9"/>',
  threatened: '<path d="M16 9l7.5 13h-15z M16 14v3.5 M16 19.6v.1"/>',
  damaged: '<path d="M16 9v8.5 M16 22.4v.1" stroke-width="3.6"/>',
  destroyed: '<path d="M11 11l10 10 M21 11L11 21"/>'
}

interface BadgeMarks {
  unconfirmed?: boolean
  disputed?: boolean
}

export function badgeSvg(state: StatusState, marks: BadgeMarks = {}, size = 16): string {
  const disc = `<circle cx="16" cy="16" r="11.5" fill="${STATE_COLOURS[state]}" stroke="#fff" stroke-width="2"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${UNITS} ${UNITS}">${disc}${signAndMarks(state, marks)}</svg>`
}

function signAndMarks(state: StatusState, marks: BadgeMarks): string {
  const sign = `<g fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${SIGNS[state]}</g>`
  const question = marks.unconfirmed
    ? corner(25, '<path d="M23 23.4a2 2 0 1 1 2.8 1.8q-.8.4-.8 1.2 M25 28.2v.1"/>')
    : ''
  const unequal = marks.disputed ? corner(7, '<path d="M22.5 5.6h5 M22.5 8.4h5 M26.4 3.6l-2.8 6.8"/>') : ''
  return `${sign}${question}${unequal}`
}

/** The pin's height for its width: the badge, and a point under it. */
export const PIN_RATIO = 1.4

/** A pylon with something wrong: its badge on a pin, whose tip is on the pylon. */
export function pinSvg(state: StatusState, marks: BadgeMarks, width: number): string {
  const height = UNITS * PIN_RATIO
  const tip = height - 1.5
  const shape = `<path d="M16 ${tip}L6.5 24.5A12.5 12.5 0 1 1 25.5 24.5z" fill="${STATE_COLOURS[state]}" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width * PIN_RATIO}" viewBox="0 0 ${UNITS} ${height}">${shape}${signAndMarks(state, marks)}</svg>`
}

/** A small white disc at the badge's right, at this height, with a mark in it. */
function corner(y: number, mark: string): string {
  const disc = `<circle cx="25" cy="${y}" r="6.2" fill="#fff" stroke="#333" stroke-width="1.2"/>`
  return `${disc}<g fill="none" stroke="#111" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${mark}</g>`
}

/** The badge as an element, for the page. */
export function badge(state: StatusState, marks: BadgeMarks = {}, size = 16): HTMLElement {
  const holder = document.createElement('span')
  holder.className = 'oim-status-badge'
  holder.innerHTML = badgeSvg(state, marks, size)
  return holder
}
