// Fork: a line put together again from the pieces its tiles cut it into: those that
// touch, one after the other, from the pieces already known to be its own. Pure.
import type { Geometry, Position } from 'geojson'

/** A piece of line with the box around it (to rule out most pairs at once). */
export interface LinePiece {
  points: Position[]
  west: number
  south: number
  east: number
  north: number
}

function linePiece(points: Position[]): LinePiece {
  const piece = { points, west: Infinity, south: Infinity, east: -Infinity, north: -Infinity }
  for (const [x, y] of points) {
    piece.west = Math.min(piece.west, x)
    piece.east = Math.max(piece.east, x)
    piece.south = Math.min(piece.south, y)
    piece.north = Math.max(piece.north, y)
  }
  return piece
}

/** The separate lines of some geometries (one feature can hold several). */
export function linePieces(geometries: Geometry[]): LinePiece[] {
  return geometries.flatMap((geometry) => {
    if (geometry.type === 'LineString') return [linePiece(geometry.coordinates)]
    if (geometry.type === 'MultiLineString') return geometry.coordinates.map(linePiece)
    return []
  })
}

/** The place on a line nearest a point, as if the Earth were flat. */
function nearestOnSegment([x, y]: Position, a: Position, b: Position): Position {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const length2 = dx * dx + dy * dy
  if (!length2) return a
  const along = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / length2))
  return [a[0] + along * dx, a[1] + along * dy]
}

const distance = (a: Position, b: Position) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** The place on a piece nearest a point, and how far it is (in the pieces' units). */
export function nearestOnPiece(point: Position, piece: LinePiece): { place: Position; away: number } {
  let best = { place: piece.points[0], away: distance(point, piece.points[0]) }
  for (let i = 1; i < piece.points.length; i++) {
    const place = nearestOnSegment(point, piece.points[i - 1], piece.points[i])
    const away = distance(point, place)
    if (away < best.away) best = { place, away }
  }
  return best
}

/** The piece nearest a point, when one is within `reach`. */
export function nearestPiece(point: Position, pieces: LinePiece[], reach: number): LinePiece | undefined {
  let best: { piece: LinePiece; away: number } | undefined
  for (const piece of pieces) {
    const { away } = nearestOnPiece(point, piece)
    if (away <= reach && away < (best?.away ?? Infinity)) best = { piece, away }
  }
  return best?.piece
}

/** The place on some pieces nearest a point (their first without one); null: no pieces. */
export function placeOn(pieces: LinePiece[], point: Position | null): Position | null {
  const nearest = point && nearestPiece(point, pieces, Infinity)
  return nearest ? nearestOnPiece(point, nearest).place : (pieces[0]?.points[0] ?? null)
}

function boxesTouch(a: LinePiece, b: LinePiece, gap: number): boolean {
  return (
    a.west <= b.east + gap && b.west <= a.east + gap && a.south <= b.north + gap && b.south <= a.north + gap
  )
}

const endsOf = ({ points }: LinePiece) => [points[0], points[points.length - 1]]

const endsOn = (a: LinePiece, b: LinePiece, gap: number) =>
  endsOf(a).some((end) => nearestOnPiece(end, b).away <= gap)

/** Whether one goes on into the other: a tile's cut leaves an end, and the neighbour's
 * piece passes over it (tiles overlap a little). Two lines side by side don't touch,
 * however near: neither ends on the other. */
function touch(a: LinePiece, b: LinePiece, gap: number): boolean {
  return boxesTouch(a, b, gap) && (endsOn(a, b, gap) || endsOn(b, a, gap))
}

/** The pieces that make one line with `start`, itself included, step by step. `gap`:
 * how far apart two pieces still touch (in the pieces' units). */
export function joined(start: LinePiece[], pieces: LinePiece[], gap: number): LinePiece[] {
  const found = [...start]
  let left = pieces.filter((piece) => !start.includes(piece))
  for (let at = 0; at < found.length; at++) {
    const next = left.filter((piece) => touch(found[at], piece, gap))
    found.push(...next)
    left = left.filter((piece) => !next.includes(piece))
  }
  return found
}
