// Fork: where a picture, symbol or marker of My layers is on screen: the box around
// its image, its empty margins left out. For the selection's outline and resize handle
// (render.ts), whose size on screen the caller knows (its own, times its layer's scale).
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { UserFeature } from '../model/model.ts'
import { pointOf } from '../model/shapes.ts'
import { resizable, scaledBox, visibleBox } from './geometry.ts'
import { iconName } from './icons.ts'
import { OUTLINE_PAD_PX } from './render.constants.ts'
import type { IconBox } from './render.types.ts'

export class IconFrames {
  // The visible part of each image (by name): see visibleBox.
  private boxes = new Map<string, IconBox>()

  constructor(private readonly map: MapLibreMap) {}

  /** Where a point feature's image is drawn, its empty margins left out: px from
   * its centre at size 1. */
  box(feature: UserFeature): IconBox | null {
    const name = iconName(feature.properties)
    const image = name ? this.map.getImage(name) : null
    if (!name || !image) return null
    const key = `${name}@${image.data.width}x${image.data.height}`
    let box = this.boxes.get(key)
    if (!box) {
      box = visibleBox(image.data.data, image.data.width, image.data.height, image.pixelRatio || 1)
      this.boxes.set(key, box)
    }
    return box
  }

  /** The outline around its image, on the map (null: it has none, or it isn't loaded). */
  outline(feature: UserFeature, size: number): GeoJSON.Feature[] | null {
    const box = resizable(feature) ? this.box(feature) : null
    if (!box) return null
    const { left, top, right, bottom } = scaledBox(box, size, OUTLINE_PAD_PX)
    const at = pointOf(feature)
    const ring = [
      [left, top],
      [right, top],
      [right, bottom],
      [left, bottom],
      [left, top]
    ].map(([x, y]) => this.offsetOnScreen(at, x, y))
    return [
      { type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] }, properties: { outline: true } }
    ]
  }

  /** Where the resize handle goes: the bottom-right corner of the image. */
  resizeHandle(feature: UserFeature, size: number): [number, number] | null {
    const box = resizable(feature) ? this.box(feature) : null
    if (!box) return null
    const { right, bottom } = scaledBox(box, size)
    return this.offsetOnScreen(pointOf(feature), right, bottom)
  }

  /** A point `dx`, `dy` screen pixels from another, on the map. */
  private offsetOnScreen(at: [number, number], dx: number, dy: number): [number, number] {
    const p = this.map.project(at)
    const moved = this.map.unproject([p.x + dx, p.y + dy])
    return [moved.lng, moved.lat]
  }
}
