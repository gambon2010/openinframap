/*
 * Fork: highlight what the details panel shows. Any clicked feature: points with
 * a glowing circle, areas with an outline and a light fill, lines along their
 * length. One for the whole page (left-column.tsx); modules can draw into it
 * (modules/grid/line.tsx: the whole power line), or draw their own and clear it with
 * this one (onClear: modules/roads/lane-highlight.ts, a whole tram line).
 */
import {
  Map,
  GeoJSONSource,
  LayerSpecification,
  LngLatBounds,
  MapGeoJSONFeature,
  FilterSpecification,
  ExpressionSpecification
} from 'maplibre-gl'
import type { Feature, Geometry } from 'geojson'
import { sourceGeometry } from '../core/map-data.ts'
import { buildingOutline, isBuildingLayer, joinPieces } from '../core/buildings.ts'

const SOURCE = 'feature_highlight'
const YELLOW = '#ffd400'
const DARK_YELLOW = '#b88a00'
// An area smaller than this on screen is easier to see as its icon.
const MIN_AREA_PIXELS = 16
// How long to wait for a feature's whole shape before drawing the tiles' pieces (ms).
const WHOLE_SHAPE_WAIT = 400
// Parallel lines of a way with several voltages (as upstream's style_oim_power.ts).
const PARALLEL_SPACING = 14
const PARALLEL_MIN_ZOOM = 10

/** A feature's whole shape, which the map's tiles only have in pieces; null: none. */
type LoadWhole = (feature: MapGeoJSONFeature) => Promise<Geometry | null>

const wholeShapes: { prefix: string; load: LoadWhole }[] = []

/** For a module's own layers (ids starting with `prefix`): how to get the whole of a
 * clicked piece, lit in its place once it comes. */
export function addWholeShape(prefix: string, load: LoadWhole) {
  wholeShapes.push({ prefix, load })
}

export class FeatureHighlight {
  _map: Map
  _request = 0
  private _onClear: (() => void)[] = []

  constructor(map: Map) {
    this._map = map
    const addLayers = () => {
      if (map.getSource(SOURCE)) return
      map.addSource(SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      const before = firstInfrastructureLabel(map)
      for (const layer of highlightLayers()) map.addLayer(layer, before)
    }
    if (map.isStyleLoaded()) addLayers()
    else map.once('load', addLayers)
  }

  /** Highlight a clicked feature right away, from the map's own tiles. */
  showFeature(feature: MapGeoJSONFeature) {
    this._request++
    const osmId = feature.properties['osm_id']
    // Plants, substations and wind farms are drawn as an area and an icon.
    // Highlight the area when it's big enough to see, otherwise the icon.
    const drawn =
      osmId === undefined
        ? []
        : this._map
            .queryRenderedFeatures({ filter: ['==', ['get', 'osm_id'], osmId] })
            .filter((f) => f.source === feature.source)
    const area = feature.geometry.type.endsWith('Polygon')
      ? feature
      : drawn.find((f) => f.geometry.type.endsWith('Polygon'))
    if (area && this.screenSize(area) >= MIN_AREA_PIXELS) {
      this.showWhole(area)
      return
    }
    const icon = feature.geometry.type === 'Point' ? feature : drawn.find((f) => f.geometry.type === 'Point')
    if (icon) {
      this.setData([{ type: 'Feature', geometry: icon.geometry, properties: {} }])
    } else if (area) {
      // A tiny area without an icon: a circle at its centre is easier to spot.
      const centre = this.bounds(area).getCenter()
      this.setData([
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [centre.lng, centre.lat] },
          properties: {}
        }
      ])
    } else {
      this.showWhole(feature)
    }
  }

  /**
   * An area or a line: its whole shape from the backend. Tiles cut big areas at
   * their edges, so outlining the tiles' pieces draws those cuts as lines across
   * the area: they're only drawn if the backend doesn't answer in a moment.
   */
  private showWhole(feature: MapGeoJSONFeature) {
    const stillWanted = this.begin()
    const pieces = this.allPieces(feature)
    // A shop's is a letter and a number ("n123"): a point, whole in its tile.
    const id = Number(feature.properties['osm_id'])
    if (!Number.isFinite(id) || !feature.sourceLayer) {
      this.setData(pieces)
      const own = wholeShapes.find(({ prefix }) => feature.layer.id.startsWith(prefix))
      void own?.load(feature).then((geometry) => {
        if (geometry && stillWanted()) this.setData([{ type: 'Feature', geometry, properties: {} }])
      })
      return
    }
    this.setData([])
    const fallback = window.setTimeout(() => {
      if (stillWanted()) this.setData(pieces)
    }, WHOLE_SHAPE_WAIT)
    void sourceGeometry(feature.sourceLayer, id, feature.geometry).then((geometry) => {
      if (!geometry || !stillWanted()) return
      window.clearTimeout(fallback)
      this.setData([{ type: 'Feature', geometry, properties: {} }])
    })
  }

  /** Several things at once, as the map draws them: a ring around each point, an outline
   * around each area. */
  showAll(features: MapGeoJSONFeature[]) {
    this._request++
    this.setData(features.flatMap((feature) => this.allPieces(feature)))
  }

  /** A big area or long line is split over several tiles: collect all pieces. A
   * building's are joined into one outline (core/buildings.ts: they overlap a little). */
  allPieces(feature: MapGeoJSONFeature): Feature[] {
    if (isBuildingLayer(feature.layer.id)) {
      const outline = buildingOutline(this._map, feature)
      if (outline) return [{ type: 'Feature', geometry: outline, properties: {} }]
    }
    const pieces = this.sameFeature(feature)
    if (!pieces.length) return [{ type: 'Feature', geometry: feature.geometry, properties: {} }]
    // An area's pieces joined into one outline: no cut lines where the tiles end.
    const outline = joinPieces(pieces.map((piece) => piece.geometry))
    if (outline) return [{ type: 'Feature', geometry: outline, properties: {} }]
    return pieces.map((piece) => ({ type: 'Feature', geometry: piece.geometry, properties: {} }))
  }

  /** The pieces of one feature in the loaded tiles: by its OSM id, else by the tile
   * layer's own id (a base made by the build has no OSM id: bug, only the clicked
   * tile's piece was highlighted). */
  private sameFeature(feature: MapGeoJSONFeature): { geometry: GeoJSON.Geometry }[] {
    if (!feature.source) return []
    const osmId = feature.properties['osm_id']
    let filter: FilterSpecification | undefined
    if (osmId !== undefined) filter = ['==', ['get', 'osm_id'], osmId]
    else if (feature.id !== undefined) filter = ['==', ['id'], feature.id]
    if (!filter) return []
    return this._map.querySourceFeatures(feature.source, { sourceLayer: feature.sourceLayer, filter })
  }

  bounds(feature: MapGeoJSONFeature): LngLatBounds {
    const bounds = new LngLatBounds()
    const add = (coords: unknown): void => {
      if (typeof (coords as number[])[0] === 'number') bounds.extend(coords as [number, number])
      else (coords as unknown[]).forEach(add)
    }
    if ('coordinates' in feature.geometry) add(feature.geometry.coordinates)
    return bounds
  }

  /**
   * Size on screen in pixels (larger of width and height) of the biggest single
   * part: a plant made of several small, far-apart parts is still small to see.
   */
  screenSize(feature: MapGeoJSONFeature): number {
    const geometry = feature.geometry
    const parts =
      geometry.type === 'MultiPolygon'
        ? geometry.coordinates
        : geometry.type === 'Polygon'
          ? [geometry.coordinates]
          : []
    let largest = 0
    for (const polygon of parts) {
      const bounds = new LngLatBounds()
      for (const coord of polygon[0]) bounds.extend(coord as [number, number])
      const a = this._map.project(bounds.getSouthWest())
      const b = this._map.project(bounds.getNorthEast())
      largest = Math.max(largest, Math.abs(a.x - b.x), Math.abs(a.y - b.y))
    }
    return largest
  }

  /**
   * Something new is about to be highlighted (after a wait, e.g. fetching it):
   * returns whether it's still wanted, i.e. nothing else was highlighted since.
   */
  begin(): () => boolean {
    const request = ++this._request
    return () => request === this._request
  }

  /** Highlight a location (a search result that isn't a map feature). */
  showPoint(longitude: number, latitude: number) {
    this.showShape({ type: 'Point', coordinates: [longitude, latitude] })
  }

  /** Highlight a shape that isn't a map feature (a search result's outline: an IGN sheet). */
  showShape(geometry: Geometry) {
    this._request++
    this.setData([{ type: 'Feature', geometry, properties: {} }])
  }

  clear() {
    this._request++
    this.setData([])
    for (const cleared of this._onClear) cleared()
  }

  /** Calls `cleared` whenever the highlight is cleared (the details closed, or
   * something else picked): for a module's own highlight drawn beside this one. */
  onClear(cleared: () => void) {
    this._onClear.push(cleared)
  }

  setData(features: Feature[]) {
    const source = this._map.getSource(SOURCE) as GeoJSONSource | undefined
    source?.setData({ type: 'FeatureCollection', features })
  }
}

/** Where the highlight goes in the map's layers: above the whole background map (its
 * labels come early in the stack, below its water and roads), but below the first
 * infrastructure label or icon, so names and icons stay readable on top. */
function firstInfrastructureLabel(map: Map): string | undefined {
  return map
    .getStyle()
    .layers.find((layer) => layer.type === 'symbol' && 'source' in layer && layer.source !== 'basemap')?.id
}

/** An area's light fill; a line's glow and its darker middle; a point's ring. */
function highlightLayers(): LayerSpecification[] {
  const offset = parallelOffset()
  const notPoints: FilterSpecification = ['!=', ['geometry-type'], 'Point']
  const lineLayout = { 'line-cap': 'round', 'line-join': 'round' } as const
  return [
    {
      id: 'feature_highlight_fill',
      type: 'fill',
      source: SOURCE,
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: { 'fill-color': YELLOW, 'fill-opacity': 0.25 }
    },
    {
      id: 'feature_highlight_glow',
      type: 'line',
      source: SOURCE,
      filter: notPoints,
      layout: lineLayout,
      paint: {
        'line-color': YELLOW,
        'line-width': 12,
        'line-blur': 3,
        'line-opacity': 0.75,
        'line-offset': offset
      }
    },
    {
      id: 'feature_highlight_line',
      type: 'line',
      source: SOURCE,
      filter: notPoints,
      layout: lineLayout,
      paint: { 'line-color': DARK_YELLOW, 'line-width': 2, 'line-offset': offset }
    },
    {
      id: 'feature_highlight_point',
      type: 'circle',
      source: SOURCE,
      filter: ['==', ['geometry-type'], 'Point'],
      // Bigger than the plant/substation icons (~26 px), so the ring shows around them.
      paint: {
        'circle-radius': 22,
        'circle-color': YELLOW,
        'circle-opacity': 0.45,
        'circle-stroke-color': DARK_YELLOW,
        'circle-stroke-width': 3
      }
    }
  ]
}

/** A way carrying several voltages is drawn as parallel lines, one per voltage
 * (upstream's voltage_offset, style_oim_power.ts: 14 px apart, from zoom 10, closer
 * below zoom 21): a highlight with `vindex` / `vcount` sits on one of them. */
function parallelOffset(): ExpressionSpecification {
  const count: ExpressionSpecification = ['coalesce', ['get', 'vcount'], 1]
  const index: ExpressionSpecification = ['coalesce', ['get', 'vindex'], 1]
  const spread: ExpressionSpecification = [
    'case',
    ['>=', count, 3],
    ['*', ['-', index, 2], PARALLEL_SPACING],
    ['==', count, 2],
    ['-', ['*', ['-', index, 1], PARALLEL_SPACING], PARALLEL_SPACING / 2],
    0
  ]
  return [
    'interpolate',
    ['linear'],
    ['zoom'],
    PARALLEL_MIN_ZOOM - 0.001,
    0,
    PARALLEL_MIN_ZOOM,
    ['*', 0.3, spread],
    21,
    spread
  ]
}
