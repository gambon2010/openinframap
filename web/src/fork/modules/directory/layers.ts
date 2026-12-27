// Fork: the directory's results on the map (docs/STYLE.md): circles with their count
// where several are close together, a dot where one place is, hollow when INSEE only knows
// the town; and the area the search is kept to, dashed. Its tiles are the search's
// (backend.ts), their address its filters.
import type { ExpressionSpecification, GeoJSONSource, Map, VectorTileSource } from 'maplibre-gl'
import type { Feature, FeatureCollection } from 'geojson'
import { font } from '../../../style/common.ts'
import { circle } from '../../core/earth.ts'
import { directoryUrl } from './backend.ts'
import { CLOSED_COLOUR, FOUND_COLOUR, FOUND_TILES_LAYER, FOUND_TILES_ZOOM } from './directory.constants.ts'
import { type Filters, cornersOf, nearOf } from './filters.ts'

const SOURCE = 'directory_found'
const AREA_SOURCE = 'directory_area'
const CIRCLES = 'directory_circles'
const COUNTS = 'directory_counts'
const DOTS = 'directory_dots'
const AREA = 'directory_area_line'
const LAYERS = [AREA, CIRCLES, DOTS, COUNTS]
/** Those a click opens. */
export const CLICKED_LAYERS = [DOTS, CIRCLES]

const WHITE = '#ffffff'
const COUNT_TEXT = 11

const count: ExpressionSpecification = ['get', 'count']
const isOne: ExpressionSpecification = ['==', count, 1]
const colour: ExpressionSpecification = ['case', ['==', ['get', 'closed'], true], CLOSED_COLOUR, FOUND_COLOUR]
const isRough: ExpressionSpecification = ['==', ['get', 'rough'], true]

/** A circle's size: more with each ten times as many, never past its square of the
 * tile (64 pixels: tiles.py), so two never cover each other. */
const circleRadius: ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['log10', count],
  0,
  9,
  3,
  17,
  7,
  29
]
const dotRadius: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 6, 3.5, 14, 6, 18, 9]

/** "1.2M", "34k", "340": a circle's count, short. */
const countText: ExpressionSpecification = [
  'case',
  ['>=', count, 1e6],
  ['concat', ['to-string', ['/', ['round', ['/', count, 1e5]], 10]], 'M'],
  ['>=', count, 1e4],
  ['concat', ['to-string', ['round', ['/', count, 1e3]]], 'k'],
  ['to-string', count]
]

function addLayers(map: Map) {
  map.addSource(AREA_SOURCE, { type: 'geojson', data: collection([]) })
  map.addSource(SOURCE, { type: 'vector', tiles: [], maxzoom: FOUND_TILES_ZOOM })
  map.addLayer({
    id: AREA,
    type: 'line',
    source: AREA_SOURCE,
    paint: { 'line-color': FOUND_COLOUR, 'line-width': 2, 'line-dasharray': [3, 2] }
  })
  const found = { source: SOURCE, 'source-layer': FOUND_TILES_LAYER }
  map.addLayer({
    ...found,
    id: CIRCLES,
    type: 'circle',
    filter: ['!', isOne],
    paint: {
      'circle-radius': circleRadius,
      'circle-color': colour,
      'circle-opacity': 0.85,
      'circle-stroke-color': WHITE,
      'circle-stroke-width': 1.5
    }
  })
  map.addLayer({
    ...found,
    id: DOTS,
    type: 'circle',
    filter: isOne,
    paint: {
      'circle-radius': dotRadius,
      'circle-color': ['case', isRough, WHITE, colour],
      'circle-stroke-color': ['case', isRough, colour, WHITE],
      'circle-stroke-width': ['case', isRough, 2.5, 1.5]
    }
  })
  map.addLayer({
    ...found,
    id: COUNTS,
    type: 'symbol',
    filter: ['!', isOne],
    layout: {
      'text-field': countText,
      'text-font': font,
      'text-size': COUNT_TEXT,
      // Every circle says how many, whatever is near.
      'text-allow-overlap': true,
      'text-ignore-placement': true
    },
    paint: { 'text-color': WHITE }
  })
}

const collection = (features: Feature[]): FeatureCollection => ({ type: 'FeatureCollection', features })

/** The areas a search is kept to, as drawn: around a point, inside an area. */
export function areasOf(filters: Filters): FeatureCollection {
  const near = nearOf(filters.near)
  const corners = cornersOf(filters.inside)
  const rings = [
    ...(near ? [circle([near.lon, near.lat], near.km * 1000)] : []),
    ...(corners.length ? [[...corners, corners[0]]] : [])
  ]
  return collection(
    rings.map((ring) => ({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: ring }
    }))
  )
}

export class FoundLayers {
  private shown: Filters | null = null

  constructor(private readonly map: Map) {}

  /** Draws a search's results, in place of the last ones; null: nothing. */
  show(filters: Filters | null) {
    if (filters === this.shown) return
    this.shown = filters
    const { map } = this
    if (!filters) {
      if (map.getSource(SOURCE)) this.remove()
      return
    }
    if (!map.getSource(SOURCE)) addLayers(map)
    map.getSource<GeoJSONSource>(AREA_SOURCE)?.setData(areasOf(filters))
    map.getSource<VectorTileSource>(SOURCE)?.setTiles([directoryUrl('tiles/{z}/{x}/{y}.mvt', filters)])
  }

  private remove() {
    for (const layer of LAYERS) this.map.removeLayer(layer)
    for (const source of [SOURCE, AREA_SOURCE]) this.map.removeSource(source)
  }
}
