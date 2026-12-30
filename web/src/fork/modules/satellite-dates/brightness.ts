// Fork: the days of a place made about as bright as each other: in winter the sun is low
// and the images dark, which would hide what changed. Only as they're drawn: the files
// stay as Sentinel-2 has them. Pure.
import { clamp } from '../../core/math.ts'

/** The brightness of the ground in a summer image (of 255). */
const USUAL = 85
/** From this on it's clouds, snow or a pale roof: not counted. */
const WHITE = 170
const MOST = 2.2
const CHANNELS = 4

/** How many times brighter to draw a day, from its pixels (red, green, blue, opacity). */
export function brightening(pixels: Uint8ClampedArray): number {
  let sum = 0
  let count = 0
  for (let at = 0; at < pixels.length; at += CHANNELS) {
    const [red, green, blue, opacity] = pixels.subarray(at, at + CHANNELS)
    if (!opacity || Math.min(red, green, blue) >= WHITE) continue
    sum += (red + green + blue) / 3
    count++
  }
  return count ? clamp(USUAL / (sum / count), 1, MOST) : 1
}
