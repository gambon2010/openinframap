// Fork: the squares satellite images are kept by (the web map's tiles at zoom 12) and the
// areas made of them, as the backend has them (satellite_dates/squares.py). Pure.
import { clamp } from '../../core/math.ts'
import type { LngLat } from '../../core/earth.ts'

const ZOOM = 12
const SQUARES_ACROSS = 2 ** ZOOM
/** A square's picture, in pixels each way. */
export const SQUARE_PIXELS = 1024
/** The sizes an area can have, in squares across. */
export const SIZES = [1, 2, 3, 4]
const EARTH_KM = 40_075

/** A block of squares: its north-west one, and how many across (as many down). */
export interface Area {
  x: number
  y: number
  across: number
}

export const areaName = ({ x, y, across }: Area): string => `${x}-${y}-${across}`

export function areaNamed(name: string): Area {
  const [x, y, across] = name.split('-').map(Number)
  return { x, y, across }
}

/** The area around a point: the point's square in its middle, or beside it. */
export function areaAround([lng, lat]: LngLat, across: number): Area {
  const x = ((lng + 180) / 360) * SQUARES_ACROSS
  const y = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * SQUARES_ACROSS
  // An even number across: the side the point is nearest.
  const from = (at: number) => clamp(Math.round(at - across / 2), 0, SQUARES_ACROSS - across)
  return { x: from(x), y: from(y), across }
}

export interface Edges {
  west: number
  south: number
  east: number
  north: number
}

export function edgesOf({ x, y, across }: Area): Edges {
  const longitude = (column: number) => (column / SQUARES_ACROSS) * 360 - 180
  const latitude = (row: number) =>
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * row) / SQUARES_ACROSS))) * 180) / Math.PI
  return {
    west: longitude(x),
    south: latitude(y + across),
    east: longitude(x + across),
    north: latitude(y)
  }
}

/** Its corners, clockwise from the north-west. */
export function cornersOf(area: Area): [LngLat, LngLat, LngLat, LngLat] {
  const { west, south, east, north } = edgesOf(area)
  return [
    [west, north],
    [east, north],
    [east, south],
    [west, south]
  ]
}

export function squaresOf({ x, y, across }: Area): { x: number; y: number }[] {
  const steps = [...Array(across).keys()]
  return steps.flatMap((down) => steps.map((right) => ({ x: x + right, y: y + down })))
}

/** How wide on the ground at a latitude: squares get smaller away from the equator. */
export function kilometresAcross(across: number, latitude: number): number {
  return (across * EARTH_KM * Math.cos((latitude * Math.PI) / 180)) / SQUARES_ACROSS
}
