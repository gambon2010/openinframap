import { describe, expect, it } from 'vitest'
import type { Map, MapGeoJSONFeature } from 'maplibre-gl'
import { FeatureHighlight } from './highlight.ts'

/** A square from x0 to x1 (degrees), 0 to 1 high. */
const square = (x0: number, x1: number): GeoJSON.Polygon => ({
  type: 'Polygon',
  coordinates: [
    [
      [x0, 0],
      [x1, 0],
      [x1, 1],
      [x0, 1],
      [x0, 0]
    ]
  ]
})

describe('a highlighted area cut by the tiles', () => {
  it('is one outline, gathered by the tile id when it has no OSM id (a base the build made)', () => {
    const asked: unknown[] = []
    // Two tiles' pieces of the same area, overlapping a little as tiles do.
    const map = {
      on: () => undefined,
      querySourceFeatures: (_source: string, options: { filter: unknown }) => {
        asked.push(options.filter)
        return [{ geometry: square(0, 1.01) }, { geometry: square(1, 2) }]
      }
    } as unknown as Map
    const highlight = Object.create(FeatureHighlight.prototype) as FeatureHighlight
    highlight._map = map
    const clicked = {
      id: 7,
      source: 'sites',
      sourceLayer: 'sites_area',
      layer: { id: 'sites_military_area' },
      properties: {},
      geometry: square(0, 1.01)
    } as unknown as MapGeoJSONFeature
    const pieces = highlight.allPieces(clicked)
    expect(asked).toEqual([['==', ['id'], 7]])
    expect(pieces).toHaveLength(1)
    expect(pieces[0].geometry.type).toBe('Polygon')
  })
})

describe('the highlight on the map', () => {
  /** A map whose style is loaded (or not): the layers and sources added to it. */
  const fakeMap = (loaded: boolean) => {
    const added: { id: string; type: string; before?: string; paint: Record<string, unknown> }[] = []
    const sources: string[] = []
    let onLoad: () => void = () => {}
    const map = {
      isStyleLoaded: () => loaded,
      once: (_event: string, run: () => void) => (onLoad = run),
      getSource: (id: string) => (sources.includes(id) ? {} : undefined),
      addSource: (id: string) => sources.push(id),
      addLayer: (layer: { id: string; type: string; paint: Record<string, unknown> }, before?: string) =>
        added.push({ ...layer, before }),
      getStyle: () => ({
        layers: [
          { id: 'basemap_labels', type: 'symbol', source: 'basemap' },
          { id: 'power_line', type: 'line', source: 'power' },
          { id: 'power_labels', type: 'symbol', source: 'power' }
        ]
      })
    } as unknown as Map
    return { map, added, sources, load: () => onLoad() }
  }

  it('an area filled, lines glowing and outlined, points ringed: under the first infrastructure label', () => {
    const { map, added, sources } = fakeMap(true)
    new FeatureHighlight(map)
    expect(sources).toEqual(['feature_highlight'])
    expect(added.map((l) => [l.id, l.type, l.before])).toEqual([
      ['feature_highlight_fill', 'fill', 'power_labels'],
      ['feature_highlight_glow', 'line', 'power_labels'],
      ['feature_highlight_line', 'line', 'power_labels'],
      ['feature_highlight_point', 'circle', 'power_labels']
    ])
  })

  it("a line on one of a way's parallel voltages: offset as upstream draws them", () => {
    const { map, added } = fakeMap(true)
    new FeatureHighlight(map)
    const glow = added.find((l) => l.id === 'feature_highlight_glow')!
    const line = added.find((l) => l.id === 'feature_highlight_line')!
    expect(glow.paint['line-offset']).toEqual(line.paint['line-offset'])
    expect(glow.paint['line-offset']).toEqual([
      'interpolate',
      ['linear'],
      ['zoom'],
      9.999,
      0,
      10,
      ['*', 0.3, expect.anything()],
      21,
      expect.anything()
    ])
  })

  it('the style not loaded yet: added once it is, and only once', () => {
    const { map, added, load } = fakeMap(false)
    new FeatureHighlight(map)
    expect(added).toHaveLength(0)
    load()
    load()
    expect(added).toHaveLength(4)
  })
})
