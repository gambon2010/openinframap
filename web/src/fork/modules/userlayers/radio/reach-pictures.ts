// Fork: where My layers' radios are heard, on the map: over the background and its light
// roads, under the data and the names (docs/STYLE.md). A radio's picture goes with it:
// hidden with its layer, gone while its reach is computed again.
import type { Map as MapLibre } from 'maplibre-gl'
import type { LngLat } from '../../../core/earth.ts'
import { type Bounds, background, firstDataLayer } from '../../../services/background.ts'
import type { UserLayer } from '../model/model.ts'
import { type CommonPicture, commonPicture, commonReach, pictureUrl } from './common.ts'
import { type Reach, reaches } from './reaches.ts'
import { radioSettingsOf, reachQuestion } from './settings.ts'

/** Not "user_…": those are My layers' items (map/render-layers.ts tidies them). */
const PREFIX = 'radio-reach:'
const COMMON = `${PREFIX}common`
const OPACITY = 0.55

/** A map source of a picture: from the backend, or drawn here. */
type Drawing = { bounds: Bounds } & ({ url: string } | { canvas: HTMLCanvasElement })

export class ReachPictures {
  /** The radios shown: their questions by item id. */
  private questions = new Map<string, string>()
  private readonly followed = new Map<string, () => void>()
  private common: { of: string; picture: CommonPicture | null } | null = null

  constructor(private readonly map: MapLibre) {
    reaches.onChange(() => this.place())
    commonReach.onChange(() => this.place())
    background.onChange(() => this.stack())
  }

  /** The radios of the layers shown. */
  draw(layers: Map<string, UserLayer>, hidden: Set<string>) {
    this.questions = questionsIn([...layers.values()].filter((layer) => !hidden.has(layer.id)))
    this.followShown()
    this.place()
  }

  /** The reaches drawn now. */
  drawn(): Reach[] {
    return [...this.questions.values()].flatMap((question) => reaches.ready(question) ?? [])
  }

  private followShown() {
    const shown = new Set(this.questions.values())
    for (const question of shown)
      if (!this.followed.has(question)) this.followed.set(question, reaches.follow(question))
    for (const [question, stop] of this.followed) {
      if (shown.has(question)) continue
      stop()
      this.followed.delete(question)
    }
  }

  /** The pictures there should be on the map, and no other. */
  private place() {
    // A new style is loading: drawn again after it (map/render.ts).
    if (!this.map.getStyle()) return
    const wanted = this.wanted()
    for (const { id } of this.map.getStyle().layers)
      if (id.startsWith(PREFIX) && !wanted.has(id)) this.takeOff(id)
    for (const [id, drawing] of wanted) if (!this.map.getSource(id)) this.add(id, drawing)
    this.stack()
  }

  private wanted(): Map<string, Drawing> {
    const together = this.together()
    // Alone: another radio's reach under it couldn't be told from it.
    if (together.length) {
      const common = this.commonOf(together)
      return new Map(common ? [[`${COMMON}:${this.common!.of}`, common]] : [])
    }
    return new Map(
      this.drawn().map((reach): [string, Drawing] => [
        PREFIX + reach.picture,
        { bounds: reach.bounds, url: pictureUrl(reach) }
      ])
    )
  }

  /** The radios shown of which only the common ground is asked for. */
  private together(): string[] {
    const asked = [...(commonReach.ids ?? [])].filter((id) => this.questions.has(id))
    return asked.length > 1 ? asked : []
  }

  /** Their common ground, once they're all computed and it's drawn. */
  private commonOf(items: string[]): CommonPicture | null {
    const all = items.map((id) => reaches.ready(this.questions.get(id)!))
    const found = all.filter((reach) => reach !== null)
    if (found.length < all.length) return null
    const of = found.map((reach) => reach.picture).join()
    if (this.common?.of !== of) {
      this.common = { of, picture: null }
      void commonPicture(found).then((picture) => {
        if (this.common?.of !== of) return
        this.common = { of, picture }
        commonReach.found(picture?.km2 ?? 0)
        this.place()
      })
    } else if (this.common.picture) commonReach.found(this.common.picture.km2)
    return this.common.picture
  }

  private add(id: string, drawing: Drawing) {
    const coordinates = cornersOf(drawing.bounds)
    if ('url' in drawing) this.map.addSource(id, { type: 'image', url: drawing.url, coordinates })
    else this.map.addSource(id, { type: 'canvas', canvas: drawing.canvas, coordinates, animate: false })
    this.map.addLayer({
      id,
      type: 'raster',
      source: id,
      // Its steps are sharp: no colour between two of them.
      paint: { 'raster-opacity': OPACITY, 'raster-fade-duration': 0, 'raster-resampling': 'nearest' }
    })
  }

  private takeOff(id: string) {
    this.map.removeLayer(id)
    this.map.removeSource(id)
  }

  private stack() {
    const layers = this.map.getStyle()?.layers ?? []
    const own = layers.filter(({ id }) => id.startsWith(PREFIX))
    const above = background.dataStart ?? firstDataLayer(this.map)
    if (!above || above.startsWith(PREFIX)) return
    const at = layers.findIndex(({ id }) => id === above)
    const below = layers.slice(Math.max(0, at - own.length), at)
    // In place already: moving them would have the map drawn again for nothing.
    if (below.length === own.length && below.every(({ id }) => id.startsWith(PREFIX))) return
    for (const { id } of own) this.map.moveLayer(id, above)
  }
}

function questionsIn(layers: UserLayer[]): Map<string, string> {
  const questions = new Map<string, string>()
  for (const layer of layers)
    for (const { id, geometry, properties } of layer.features.values())
      if (properties.kind === 'radio' && geometry.type === 'Point')
        questions.set(id, reachQuestion(geometry.coordinates as LngLat, radioSettingsOf(properties.radio)))
  return questions
}

function cornersOf([west, south, east, north]: Bounds): [LngLat, LngLat, LngLat, LngLat] {
  return [
    [west, north],
    [east, north],
    [east, south],
    [west, south]
  ]
}
