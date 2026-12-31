// Fork: the saved satellite images on the map, in their place's squares only: above the
// background with its light roads and the imagery, under the data (bold roads too) and
// the names. All squares are drawn on one canvas, so a day shows whole, at once, and two
// can be on either side of a line (which goes with the map).
import { type CanvasSource, type Map as MapLibre, Marker } from 'maplibre-gl'
import { clamp } from '../../core/math.ts'
import { background, firstDataLayer } from '../../services/background.ts'
import { squarePicture } from './backend.ts'
import { brightening } from './brightness.ts'
import { lineHandle } from './line-handle.tsx'
import { type Area, SQUARE_PIXELS, areaNamed, cornersOf, edgesOf, squaresOf } from './squares.ts'
import type { Timeline } from './timeline.ts'

export const PICTURE = 'satellite-dates'
/** Squares' pictures kept ready (4 MB each once decoded). */
const MOST_READY = 48
const LINE_WIDTH = 4
/** Enough of a square, each way, to tell how bright it is. */
const SAMPLE_PIXELS = 32
const LINE_COLOUR = '#fff'

export class DayPicture {
  private readonly canvas = document.createElement('canvas')
  private readonly ready = new Map<string, Promise<HTMLImageElement | null>>()
  private readonly handle: Marker
  private area: Area | null = null
  /** Which drawing is the latest asked for. */
  private asked = 0

  constructor(
    private readonly map: MapLibre,
    private readonly timeline: Timeline
  ) {
    this.handle = new Marker({ element: lineHandle(), draggable: true })
    this.handle.on('drag', () => this.followHandle())
    timeline.onChange(() => void this.draw())
    map.on('moveend', () => this.placeHandle())
    background.onChange(() => this.placeLayer())
    map.on('style.load', () => this.area && this.addLayer(this.area))
  }

  private async draw() {
    const asked = ++this.asked
    const { place, day, comparison, next } = this.timeline
    if (!place) return this.takeOff()
    const area = areaNamed(place.area)
    const [right, left] = await Promise.all([
      this.squares(area, day),
      comparison ? this.squares(area, comparison.day) : []
    ])
    if (asked !== this.asked) return
    if (this.area?.x !== area.x || this.area.y !== area.y || this.area.across !== area.across)
      this.moveTo(area)
    this.paint(right, left, comparison?.line ?? 0)
    this.placeHandle()
    if (next) void this.squares(area, next)
  }

  private paint(right: Picture[], left: Picture[], line: number) {
    const { canvas } = this
    const context = canvas.getContext('2d')!
    context.clearRect(0, 0, canvas.width, canvas.height)
    drawSquares(context, right)
    if (left.length) {
      const at = line * canvas.width
      context.save()
      context.beginPath()
      context.rect(0, 0, at, canvas.height)
      context.clip()
      context.clearRect(0, 0, at, canvas.height)
      drawSquares(context, left)
      context.restore()
      context.fillStyle = LINE_COLOUR
      context.fillRect(at - LINE_WIDTH / 2, 0, LINE_WIDTH, canvas.height)
    }
    // Played for a moment: the map copies the canvas again.
    const source = this.map.getSource<CanvasSource>(PICTURE)
    source?.play()
    source?.pause()
  }

  private moveTo(area: Area) {
    this.takeOff()
    this.area = area
    this.canvas.width = this.canvas.height = area.across * SQUARE_PIXELS
    this.addLayer(area)
  }

  private addLayer(area: Area) {
    if (this.map.getSource(PICTURE)) return
    this.map.addSource(PICTURE, {
      type: 'canvas',
      canvas: this.canvas,
      coordinates: cornersOf(area),
      animate: false
    })
    const layer = { id: PICTURE, type: 'raster', source: PICTURE } as const
    this.map.addLayer({ ...layer, paint: { 'raster-fade-duration': 0 } })
    this.placeLayer()
  }

  private placeLayer() {
    const above = background.dataStart ?? firstDataLayer(this.map)
    if (this.map.getLayer(PICTURE)) this.map.moveLayer(PICTURE, above)
  }

  private takeOff() {
    this.handle.remove()
    this.area = null
    if (this.map.getLayer(PICTURE)) this.map.removeLayer(PICTURE)
    if (this.map.getSource(PICTURE)) this.map.removeSource(PICTURE)
  }

  /** On the line, at the height of the map's middle, so it stays in sight. */
  private placeHandle() {
    const { comparison } = this.timeline
    if (!this.area || !comparison) {
      this.handle.remove()
      return
    }
    const { west, south, east, north } = edgesOf(this.area)
    const latitude = clamp(this.map.getCenter().lat, south, north)
    this.handle.setLngLat([west + comparison.line * (east - west), latitude]).addTo(this.map)
  }

  private followHandle() {
    if (!this.area) return
    const { west, east } = edgesOf(this.area)
    this.timeline.moveLine((this.handle.getLngLat().lng - west) / (east - west))
  }

  /** A day's squares, each with its place on the canvas. */
  private squares(area: Area, day: string): Promise<Picture[]> {
    const squares = squaresOf(area).map(async ({ x, y }) => ({
      image: await this.square(squarePicture(x, y, day)),
      left: (x - area.x) * SQUARE_PIXELS,
      top: (y - area.y) * SQUARE_PIXELS
    }))
    return Promise.all(squares)
  }

  private square(url: string): Promise<HTMLImageElement | null> {
    const image = this.ready.get(url) ?? this.load(url)
    // Last again: those not asked for longest go first.
    this.ready.delete(url)
    this.ready.set(url, image)
    for (const oldest of this.ready.keys()) {
      if (this.ready.size <= MOST_READY) break
      this.ready.delete(oldest)
    }
    return image
  }

  /** Not kept if it couldn't be had: asked for again the next time. */
  private async load(url: string): Promise<HTMLImageElement | null> {
    const image = await loaded(url)
    if (!image) this.ready.delete(url)
    return image
  }
}

interface Picture {
  image: HTMLImageElement | null
  left: number
  top: number
}

/** A day's squares, all brightened alike. */
function drawSquares(context: CanvasRenderingContext2D, pictures: Picture[]) {
  context.save()
  context.filter = `brightness(${brightening(sampleOf(pictures))})`
  for (const { image, left, top } of pictures) if (image) context.drawImage(image, left, top)
  context.restore()
}

/** A few pixels of each square. */
function sampleOf(pictures: Picture[]): Uint8ClampedArray {
  const sample = new OffscreenCanvas(SAMPLE_PIXELS * pictures.length, SAMPLE_PIXELS)
  const context = sample.getContext('2d', { willReadFrequently: true })!
  pictures.forEach(({ image }, at) => {
    if (image) context.drawImage(image, at * SAMPLE_PIXELS, 0, SAMPLE_PIXELS, SAMPLE_PIXELS)
  })
  return context.getImageData(0, 0, sample.width, sample.height).data
}

/** null: it couldn't be had, its square stays empty. */
async function loaded(url: string): Promise<HTMLImageElement | null> {
  const image = new Image()
  image.src = url
  try {
    await image.decode()
    return image
  } catch {
    return null
  }
}
