// The status tool on a fake map: what a click, a Shift + click and a box pick.
// Pixels: 10 a degree, y down.
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { Map as MapLibre, MapGeoJSONFeature } from 'maplibre-gl'
import { OIM_TILES } from '../../../../config.ts'
import { mapMode } from '../../../../services/map-mode.ts'
import { Store } from '../../state/store.ts'
import type { Renderer } from '../render.ts'
import { Tools } from '../tools.ts'
import { MOST_PICKED } from './pick-things.ts'

const PX = 10
const LAYERS = ['power_tower', 'power_substation', 'power_substation_point', 'power_line']

function thing(sourceLayer: string, osm_id: number, geometry: GeoJSON.Geometry) {
  const feature = {
    layer: { id: sourceLayer },
    source: 'power',
    sourceLayer,
    properties: { osm_id },
    geometry
  }
  return feature as unknown as MapGeoJSONFeature
}
const tower = (id: number, at = id) => thing('power_tower', id, { type: 'Point', coordinates: [at, 0] })
const line = thing('power_line', 9, { type: 'LineString', coordinates: [[0, 0], [5, 0]] }) // prettier-ignore

let handlers: Record<string, ((e: unknown) => void)[]>
let found: MapGeoJSONFeature[]
let tools: Tools

function mouse(x: number, y: number, shiftKey = false) {
  return {
    lngLat: { lng: x / PX, lat: -y / PX },
    point: { x, y },
    originalEvent: { shiftKey },
    preventDefault: vi.fn()
  }
}

async function emit(type: string, e: unknown) {
  for (const handler of handlers[type] ?? []) handler(e)
  await new Promise((done) => setTimeout(done, 0))
}

async function dragBox(from: [number, number], to: [number, number]) {
  await emit('mousedown', mouse(...from, true))
  await emit('mousemove', mouse(...to, true))
  await emit('mouseup', mouse(...to, true))
}

const picked = () => tools.picked.all().map(({ about }) => about.id)

beforeEach(() => {
  localStorage.clear()
  if (mapMode.current) mapMode.leave(mapMode.current)
  handlers = {}
  found = []
  const map = {
    on: (type: string, handler: (e: unknown) => void) =>
      (handlers[type] = [...(handlers[type] ?? []), handler]),
    dragPan: { enable: vi.fn(), disable: vi.fn() },
    getContainer: () => document.createElement('div'),
    getCanvas: () => document.createElement('canvas'),
    getLayer: () => undefined,
    getStyle: () => ({ sources: { power: { type: 'vector', tiles: [`${OIM_TILES}/power/{z}`] } } }),
    project: ([lng, lat]: [number, number]) => ({ x: lng * PX, y: -lat * PX }),
    // My layers' own items aren't under the pointer.
    queryRenderedFeatures: (_box: unknown, options?: { layers: string[] }) => (options ? [] : found)
  }
  const drafts = {
    draft: vi.fn(),
    graphicDraft: vi.fn(),
    ghost: vi.fn(async () => {}),
    measureDraft: vi.fn()
  }
  const renderer = { drafts, selectAll: vi.fn(), featureLayerIds: () => ['user_items'] }
  tools = new Tools(map as unknown as MapLibre, new Store(), renderer as unknown as Renderer, () =>
    LAYERS.map((id) => ({ id, zorder: 1 }) as never)
  )
})

describe('the status tool', () => {
  beforeEach(() => tools.setTool({ mode: 'status' }))

  test('a click picks a thing, another on it takes it out; with Shift too', async () => {
    found = [tower(1)]
    await emit('click', mouse(10, 0))
    found = [tower(2)]
    await emit('click', mouse(20, 0, true))
    expect(picked()).toEqual([1, 2])
    found = [tower(1)]
    await emit('click', mouse(10, 0))
    expect(picked()).toEqual([2])
  })

  test('a line has no status: what to click instead', async () => {
    found = [line]
    await emit('click', mouse(10, 0))
    expect(picked()).toEqual([])
    expect(tools.message).toMatch(/not a line/)
  })

  test('a box adds everything in it, an area and its icon once, no line', async () => {
    const icon = thing('power_substation_point', 5, { type: 'Point', coordinates: [2, 0] })
    const area = thing('power_substation', 5, { type: 'Polygon', coordinates: [[[2, 0], [3, 0], [3, 1], [2, 0]]] }) // prettier-ignore
    found = [tower(1), tower(1), icon, area, line]
    await dragBox([0, -20], [40, 20])
    expect(picked()).toEqual([1, 5])
  })

  test('a big area the box only touches is left out', async () => {
    const camp = thing('power_substation', 7, { type: 'Polygon', coordinates: [[[0, 0], [90, 0], [90, 9], [0, 0]]] }) // prettier-ignore
    found = [tower(1), camp]
    await dragBox([0, -20], [40, 20])
    expect(picked()).toEqual([1])
  })

  test('no more than can be picked, and it says so', async () => {
    found = [...Array(MOST_PICKED + 5).keys()].map((id) => tower(id + 1, 1))
    await dragBox([0, -20], [40, 20])
    expect(picked()).toHaveLength(MOST_PICKED)
    expect(tools.message).toMatch(/Only 300/)
  })

  test('a Shift + click is a click, not a tiny box', async () => {
    found = [tower(1)]
    await dragBox([10, 0], [11, 0])
    expect(picked()).toEqual([])
    await emit('click', mouse(11, 0, true))
    expect(picked()).toEqual([1])
  })

  test('put down: nothing picked any more', async () => {
    found = [tower(1)]
    await emit('click', mouse(10, 0))
    tools.setTool({ mode: 'select' })
    expect(picked()).toEqual([])
  })
})

test('with no tool, Shift + click on a thing of the map starts it; not on a line, nor without Shift', async () => {
  tools.shiftClicked = vi.fn()
  found = [tower(1)]
  await emit('click', mouse(10, 0))
  found = [line]
  await emit('click', mouse(10, 0, true))
  expect(tools.shiftClicked).not.toHaveBeenCalled()
  found = [tower(1)]
  await emit('click', mouse(10, 0, true))
  expect(tools.shiftClicked).toHaveBeenCalledWith(found[0])
})
