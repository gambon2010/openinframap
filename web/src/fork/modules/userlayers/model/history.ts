// Fork: My layers' history as the bar of the past shows it (ui/timeline-bar.tsx): its
// changes grouped into pieces of work, and where each is along the slider. A position is a
// number of changes: 0 before the first, n after the nth. Pure.
import type { SavedChange } from './model.ts'

const MS_PER_MINUTE = 60_000
/** Changes saved by one person with less than this between them are one piece of work. */
const PIECE_GAP_MS = 2 * MS_PER_MINUTE
/** On the slider, a longer time with nothing saved (a night, a month) is this long. */
const LONGEST_QUIET_MS = 30 * MS_PER_MINUTE

/** The changes between two positions: `from` before its first, `to` after its last. */
export interface Piece {
  from: number
  to: number
}

/** When each change was saved, never going back (two saves can start in one order and end
 * in the other). */
export function savedTimes(changes: SavedChange[]): number[] {
  let latest = -Infinity
  return changes.map((change) => (latest = Math.max(latest, Date.parse(change.saved_at))))
}

export function piecesOf(changes: SavedChange[]): Piece[] {
  const times = savedTimes(changes)
  const pieces: Piece[] = []
  changes.forEach((change, at) => {
    const goesOn =
      at > 0 && change.author === changes[at - 1].author && times[at] - times[at - 1] < PIECE_GAP_MS
    if (goesOn) pieces[pieces.length - 1].to = at + 1
    else pieces.push({ from: at, to: at + 1 })
  })
  return pieces
}

/** Where each position is along the slider: by time, the quiet hours shortened. */
export function placesOf(changes: SavedChange[]): number[] {
  const times = savedTimes(changes)
  const places = [0]
  times.forEach((time, at) => {
    const since = at ? time - times[at - 1] : PIECE_GAP_MS
    places.push(places[at] + Math.min(since, LONGEST_QUIET_MS))
  })
  return places
}

/** The last position at or before a place of the slider. */
export function positionAt(places: number[], place: number): number {
  let [low, high] = [0, places.length - 1]
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (places[middle] <= place) low = middle
    else high = middle - 1
  }
  return low
}

/** The piece a position is in or ends (none before the first change). */
export function pieceAt(pieces: Piece[], position: number): Piece | undefined {
  return pieces.find((piece) => piece.from < position && position <= piece.to)
}

/** The end of the piece before or after a position (0 before the first). */
export function pieceBeside(pieces: Piece[], position: number, by: -1 | 1): number {
  if (by > 0) return pieces.find((piece) => piece.to > position)?.to ?? position
  return pieces.filter((piece) => piece.to < position).at(-1)?.to ?? 0
}
