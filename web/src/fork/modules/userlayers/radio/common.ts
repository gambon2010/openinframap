// Fork: the ground several radios all reach: their pictures laid over each other, the
// weakest step of each place kept.
import { MercatorCoordinate } from 'maplibre-gl'
import { Changes } from '../../../core/changes.ts'
import { RADIO_URL } from '../../../config.ts'
import { toRadians } from '../../../core/geo.ts'
import type { Bounds } from '../../../services/background.ts'
import type { Reach } from './reaches.ts'

/** Across: more would be slow to lay over each other. */
const MOST_PIXELS = 4096
const EARTH_AROUND_M = 40_075_016.7
const OPAQUE = 128

/** The radios asked about (their items' ids; null: each shows its own), and the ground
 * found. */
class CommonReach extends Changes {
  ids: ReadonlySet<string> | null = null
  /** null: not known yet. */
  km2: number | null = null

  ask(ids: string[] | null) {
    this.ids = ids && new Set(ids)
    this.km2 = null
    this.notify()
  }

  found(km2: number) {
    if (this.km2 === km2) return
    this.km2 = km2
    this.notify()
  }
}

export const commonReach = new CommonReach()

export interface CommonPicture {
  canvas: HTMLCanvasElement
  bounds: Bounds
  km2: number
}

/** Where all these bounds are; null: nowhere. */
export function commonBounds(all: Bounds[]): Bounds | null {
  const west = Math.max(...all.map((each) => each[0]))
  const south = Math.max(...all.map((each) => each[1]))
  const east = Math.min(...all.map((each) => each[2]))
  const north = Math.min(...all.map((each) => each[3]))
  return west < east && south < north ? [west, south, east, north] : null
}

/** What they all reach; null: nothing. */
export async function commonPicture(reached: Reach[]): Promise<CommonPicture | null> {
  const bounds = commonBounds(reached.map((reach) => reach.bounds))
  if (!bounds) return null
  const images = await Promise.all(reached.map((reach) => loaded(pictureUrl(reach))))
  const box = worldBox(bounds)
  // As fine as the finest of them.
  const finest = Math.max(
    ...images.map(({ naturalWidth }, at) => naturalWidth / worldBox(reached[at].bounds).width)
  )
  const scale = Math.min(finest, MOST_PIXELS / Math.max(box.width, box.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(box.width * scale))
  canvas.height = Math.max(1, Math.round(box.height * scale))
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.imageSmoothingEnabled = false
  const lay = (image: HTMLImageElement, at: number) => {
    const own = worldBox(reached[at].bounds)
    const [x, y] = [(own.x - box.x) * scale, (own.y - box.y) * scale]
    context.drawImage(image, x, y, own.width * scale, own.height * scale)
  }
  // The weaker the paler, in red, green and blue alike: the lightest is the weakest.
  context.globalCompositeOperation = 'lighten'
  images.forEach(lay)
  // Then only where each of them has something.
  context.globalCompositeOperation = 'destination-in'
  images.forEach(lay)
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
  return { canvas, bounds, km2: coveredKm2(data, canvas.width, bounds) }
}

export const pictureUrl = (reach: Reach) => `${RADIO_URL}${reach.picture.replace(/^\/radio/, '')}`

/** Bounds on the flat world map (its whole width: 1). */
function worldBox([west, south, east, north]: Bounds) {
  const top = MercatorCoordinate.fromLngLat([west, north])
  const bottom = MercatorCoordinate.fromLngLat([east, south])
  return { x: top.x, y: top.y, width: bottom.x - top.x, height: bottom.y - top.y }
}

/** The ground a picture's drawn pixels cover: smaller towards the poles than on the map. */
export function coveredKm2(pixels: ArrayLike<number>, width: number, bounds: Bounds): number {
  const [west, south, east, north] = bounds
  const pixelAtEquator = (((east - west) / 360) * EARTH_AROUND_M) / width
  const shrink = Math.cos(toRadians((south + north) / 2))
  let drawn = 0
  for (let alpha = 3; alpha < pixels.length; alpha += 4) if (pixels[alpha] >= OPAQUE) drawn++
  return (drawn * (pixelAtEquator * shrink) ** 2) / 1e6
}

async function loaded(url: string): Promise<HTMLImageElement> {
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}
