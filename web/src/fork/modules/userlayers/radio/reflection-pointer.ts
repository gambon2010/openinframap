// Fork: pointing at the map with a radio's card open: where it's heard only by way of a
// tall building, which one, marked on the map and named on the card.
import type { GeoJSONSource, Map, MapMouseEvent } from 'maplibre-gl'
import { Changes } from '../../../core/changes.ts'
import type { LngLat } from '../../../core/earth.ts'
import { RADIO_URL } from '../../../config.ts'
import type { Reach } from './reaches.ts'

const MARK = 'radio-reflection'
const COLOUR = '#4a148c'
/** The pointer has stopped there. */
const REST_MS = 150

interface Reflected {
  /** The building's wall; null: heard straight, or not at all. */
  from: LngLat | null
  /** null: no landmark there. */
  name: string | null
}

class ReflectionPointer extends Changes {
  /** By way of what it's heard under the pointer. */
  shown: { name: string | null } | null = null
  private map: Map | null = null
  private reach: Reach | null = null
  private timer = 0
  /** Which question is the latest. */
  private asked = 0

  connect(map: Map) {
    this.map = map
    map.on('mousemove', (event) => this.moved(event))
    map.on('mouseout', () => this.clear())
  }

  /** The reach whose card is open (null: none). */
  watch(reach: Reach | null) {
    this.reach = reach?.reflected_km2 ? reach : null
    this.clear()
  }

  private moved({ lngLat }: MapMouseEvent) {
    if (!this.reach) return
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => void this.look([lngLat.lng, lngLat.lat]), REST_MS)
  }

  private async look(at: LngLat) {
    const { reach } = this
    if (!reach) return
    const asked = ++this.asked
    const found = await reflectedAt(reach, at)
    if (asked !== this.asked) return
    this.shown = found.from && { name: found.name }
    this.mark(found.from && [found.from, at])
    this.notify()
  }

  private clear() {
    clearTimeout(this.timer)
    this.asked++
    if (!this.shown) return
    this.shown = null
    this.mark(null)
    this.notify()
  }

  /** From the building to the pointer. */
  private mark(way: [LngLat, LngLat] | null) {
    const { map } = this
    if (!map) return
    const data: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: way ? markOf(way) : [] }
    const source = map.getSource<GeoJSONSource>(MARK)
    if (source) {
      source.setData(data)
      return
    }
    if (!way) return
    map.addSource(MARK, { type: 'geojson', data })
    map.addLayer({
      id: `${MARK}-line`,
      type: 'line',
      source: MARK,
      paint: { 'line-color': COLOUR, 'line-width': 2, 'line-dasharray': [2, 2] }
    })
    map.addLayer({
      id: MARK,
      type: 'circle',
      source: MARK,
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-radius': 7,
        'circle-color': COLOUR,
        'circle-stroke-color': '#fff',
        'circle-stroke-width': 2
      }
    })
  }
}

export const reflectionPointer = new ReflectionPointer()

function markOf([building, pointer]: [LngLat, LngLat]): GeoJSON.Feature[] {
  return [
    {
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [building, pointer] },
      properties: {}
    },
    { type: 'Feature', geometry: { type: 'Point', coordinates: building }, properties: {} }
  ]
}

async function reflectedAt(reach: Reach, [lon, lat]: LngLat): Promise<Reflected> {
  const key = reach.picture.replace(/^\/radio\/|\.png$/g, '')
  try {
    const response = await fetch(`${RADIO_URL}/${key}/reflected?lon=${lon.toFixed(6)}&lat=${lat.toFixed(6)}`)
    if (response.ok) return (await response.json()) as Reflected
  } catch {
    // Offline for a moment: nothing marked, asked again when the pointer moves.
  }
  return { from: null, name: null }
}
