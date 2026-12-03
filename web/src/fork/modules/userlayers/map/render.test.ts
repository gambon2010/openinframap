import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { LayerSpecification, Map as MapLibreMap } from 'maplibre-gl'
import type { LayerSpecificationWithZIndex } from '../../../../style/types.ts'
import type { UserFeature, UserLayer } from '../model/model.ts'

// The images: each added when asked for (after a pause, as a real load).
const images = vi.hoisted(() => ({ asked: [] as string[] }))
vi.mock('./icons.ts', async (original) => ({
  ...(await original<typeof import('./icons.ts')>()),
  ensureImage: (map: { images: Set<string> }, name: string) => {
    images.asked.push(name)
    return new Promise<void>((done) =>
      setTimeout(() => {
        map.images.add(name)
        done()
      })
    )
  }
}))
vi.mock('../graphics/graphics.ts', async (original) => ({
  ...(await original<typeof import('../graphics/graphics.ts')>()),
  graphicsLibrary: () => Promise.resolve({})
}))

import { Renderer } from './render.ts'

/** A map keeping its sources, its layers in order (bottom first) and its images. */
function fakeMap(loaded = true) {
  const handlers: Record<string, (() => void)[]> = {}
  const layers: (LayerSpecification & { visibility?: string })[] = []
  const sources: Record<string, { data: GeoJSON.FeatureCollection }> = {}
  const at = (id: string) => layers.findIndex((l) => l.id === id)
  const map = {
    images: new Set<string>(),
    loaded,
    isStyleLoaded: () => map.loaded,
    on: (event: string, run: () => void) => (handlers[event] ??= []).push(run),
    once: (event: string, run: () => void) => (handlers[event] ??= []).push(run),
    fire: (event: string) => handlers[event]?.forEach((run) => run()),
    hasImage: (name: string) => map.images.has(name),
    getImage: () => null,
    getSource: (id: string) =>
      sources[id] && { setData: (data: GeoJSON.FeatureCollection) => (sources[id].data = data) },
    addSource: (id: string, spec: { data: GeoJSON.FeatureCollection }) => (sources[id] = { data: spec.data }),
    removeSource: (id: string) => delete sources[id],
    getLayer: (id: string) => layers[at(id)],
    addLayer: (spec: LayerSpecification, before?: string) =>
      layers.splice(before && at(before) >= 0 ? at(before) : layers.length, 0, { ...spec }),
    moveLayer: (id: string, before?: string) => {
      const [moved] = layers.splice(at(id), 1)
      layers.splice(before && at(before) >= 0 ? at(before) : layers.length, 0, moved)
    },
    removeLayer: (id: string) => layers.splice(at(id), 1),
    setLayoutProperty: (id: string, name: string, value: string) => {
      if (name === 'visibility') layers[at(id)].visibility = value
    },
    setLayerZoomRange: () => {},
    setFilter: () => {},
    getStyle: () => ({ layers: [...layers], sources: { ...sources } }),
    getZoom: () => 12,
    getCenter: () => ({ lat: 48.5, lng: 7.5 }),
    getBounds: () => ({ getWest: () => 7, getSouth: () => 48, getEast: () => 8, getNorth: () => 49 })
  }
  return { map, layers, sources }
}

const marker = (id: string): UserFeature => ({
  type: 'Feature',
  id,
  geometry: { type: 'Point', coordinates: [7.5, 48.5] },
  properties: { kind: 'marker', name: id }
})

const copiedLine = (id: string): UserFeature => ({
  type: 'Feature',
  id,
  geometry: {
    type: 'LineString',
    coordinates: [
      [7.4, 48.5],
      [7.6, 48.5]
    ]
  },
  properties: { kind: 'copy', copy: { source: 'power', sourceLayer: 'power_line', layer: 'power_line' } }
})

const layer = (id: string, features: UserFeature[]): UserLayer => ({
  id,
  name: id,
  style: {},
  features: new Map(features.map((f) => [f.id, f]))
})

const layersOf = (...list: UserLayer[]) => new Map(list.map((l) => [l.id, l]))

/** Upstream's power lines: what a copied line is drawn with. */
const upstream = (): LayerSpecificationWithZIndex[] => [
  {
    id: 'power_line',
    type: 'line',
    source: 'power',
    'source-layer': 'power_line',
    zorder: 1
  } as LayerSpecificationWithZIndex,
  {
    id: 'telecoms_line',
    type: 'line',
    source: 'telecoms',
    'source-layer': 'telecoms_line',
    zorder: 2
  } as LayerSpecificationWithZIndex
]

function renderer(loaded = true) {
  const fake = fakeMap(loaded)
  const drawer = new Renderer(fake.map as unknown as MapLibreMap, upstream)
  return { ...fake, drawer }
}

const ids = (layers: { id: string }[], prefix: string) =>
  layers.map((l) => l.id).filter((id) => id.startsWith(prefix))

beforeEach(() => {
  images.asked = []
})

describe('drawing My layers', () => {
  test('each layer: its items in its source, its graphics and measurements apart, its map layers', async () => {
    const { drawer, sources, layers } = renderer()
    await drawer.render(layersOf(layer('A', [marker('m1')])), new Set())
    expect(sources['user_A'].data.features.map((f) => f.properties!.fid)).toEqual(['m1'])
    expect(sources['user_A_g']).toBeDefined()
    expect(sources['user_A_m']).toBeDefined()
    expect(ids(layers, 'user_A_').length).toBeGreaterThan(0)
  })

  test('the selection and drafts drawn above every layer', async () => {
    const { drawer, layers } = renderer()
    await drawer.render(layersOf(layer('A', [marker('m1')])), new Set())
    const last = Math.max(...layers.flatMap((l, i) => (l.id.startsWith('user_A') ? [i] : [])))
    const selection = layers.findIndex((l) => l.id.startsWith('user_selection'))
    expect(selection).toBeGreaterThan(last)
  })

  test("an item's image loaded before it's drawn", async () => {
    const { drawer, map, sources } = renderer()
    await drawer.render(layersOf(layer('A', [marker('m1')])), new Set())
    expect(images.asked.length).toBe(1)
    expect(map.images.has(images.asked[0])).toBe(true)
    expect(sources['user_A'].data.features[0].properties!.icon).toBe(images.asked[0])
  })

  test('a hidden layer: its map layers hidden, the others shown', async () => {
    const { drawer, layers } = renderer()
    await drawer.render(layersOf(layer('A', [marker('m1')]), layer('B', [marker('m2')])), new Set(['B']))
    const visibility = (prefix: string) =>
      new Set(layers.filter((l) => l.id.startsWith(prefix)).map((l) => l.visibility))
    expect(visibility('user_A_')).toEqual(new Set(['visible']))
    expect(visibility('user_B_')).toEqual(new Set(['none']))
  })

  test("a copied line: drawn with a clone of upstream's layer for its data, only that one", async () => {
    const { drawer, layers } = renderer()
    await drawer.render(layersOf(layer('A', [copiedLine('c1')])), new Set())
    expect(ids(layers, 'user_A__')).toEqual(['user_A__power_line'])
  })

  test("stacked in the list's order, its top layer on top; again when the order changes", async () => {
    const { drawer, layers } = renderer()
    const shown = layersOf(layer('A', [marker('m1')]), layer('B', [marker('m2')]))
    const topOf = () =>
      ids(layers, 'user_')
        .filter((id) => /^user_[AB]_/.test(id))
        .at(-1)
    drawer.orderOf = () => ['A', 'B']
    await drawer.render(shown, new Set())
    expect(topOf()).toMatch(/^user_A_/)
    drawer.orderOf = () => ['B', 'A']
    await drawer.render(shown, new Set())
    expect(topOf()).toMatch(/^user_B_/)
  })

  test('a layer gone: its map layers and sources removed, the overlays kept', async () => {
    const { drawer, layers, sources } = renderer()
    await drawer.render(layersOf(layer('A', [marker('m1')]), layer('B', [marker('m2')])), new Set())
    await drawer.render(layersOf(layer('A', [marker('m1')])), new Set())
    expect(ids(layers, 'user_B')).toEqual([])
    expect(Object.keys(sources).filter((id) => id.startsWith('user_B'))).toEqual([])
    expect(ids(layers, 'user_A_').length).toBeGreaterThan(0)
    expect(sources['user_selection']).toBeDefined()
    expect(sources['user_draft']).toBeDefined()
  })

  test('copies of a kind no longer in a layer: their clones removed', async () => {
    const { drawer, layers } = renderer()
    await drawer.render(layersOf(layer('A', [copiedLine('c1')])), new Set())
    await drawer.render(layersOf(layer('A', [marker('m1')])), new Set())
    expect(ids(layers, 'user_A__')).toEqual([])
  })

  test('the style not loaded yet: drawn once the map is idle', async () => {
    const { drawer, map, sources } = renderer(false)
    await drawer.render(layersOf(layer('A', [marker('m1')])), new Set())
    expect(sources['user_A']).toBeUndefined()
    map.loaded = true
    map.fire('idle')
    await vi.waitFor(() => expect(sources['user_A']).toBeDefined())
  })

  test('newer layers given while the images load: only they are drawn', async () => {
    const { drawer, sources } = renderer()
    const older = drawer.render(layersOf(layer('A', [marker('m1')])), new Set())
    await drawer.render(layersOf(layer('B', [marker('m2')])), new Set())
    await older
    expect(sources['user_A']).toBeUndefined()
    expect(sources['user_B']).toBeDefined()
  })

  test('a new style (another background map): everything drawn again', async () => {
    const { drawer, map, layers, sources } = renderer()
    await drawer.render(layersOf(layer('A', [marker('m1')])), new Set())
    layers.splice(0)
    for (const id of Object.keys(sources)) delete sources[id]
    map.fire('style.load')
    await vi.waitFor(() => expect(sources['user_A']).toBeDefined())
    expect(ids(layers, 'user_A_').length).toBeGreaterThan(0)
  })
})
