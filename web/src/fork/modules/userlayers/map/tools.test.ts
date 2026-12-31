// What clicking, dragging, scrolling and the keyboard do in My layers (Tools), on a
// fake map and renderer with a real store: the safety net for splitting tools.ts
// (docs/plans/refactor-5e.md). Copying: tools-copy.test.ts.
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { Map as MapLibre } from 'maplibre-gl'
import { Store } from '../state/store.ts'
import { Tools } from './tools.ts'
import type { Renderer } from './render.ts'
import { FakeMap, at, fakeRenderer } from './fake-map.ts'
import { mapMode } from '../../../services/map-mode.ts'
import { UserFeature } from '../model/model.ts'

let map: FakeMap
let store: Store
let tools: Tools

async function click(lng: number, lat: number, shiftKey = false) {
  map.emit('click', at(lng, lat, shiftKey))
  // Whatever the click started (a copy may ask the backend) is finished.
  await new Promise((done) => setTimeout(done, 0))
}

function key(k: string) {
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }))
}

function items(): UserFeature[] {
  return [...store.layers.values()].flatMap((l) => [...l.features.values()])
}

/** The map finds this item under the pointer (as My layers' layers draw it). */
function under(feature: UserFeature | null) {
  map.found = (layers) =>
    feature && layers?.includes('user_items') ? [{ properties: { fid: feature.id } } as never] : []
}

beforeEach(() => {
  localStorage.clear()
  if (mapMode.current) mapMode.leave(mapMode.current)
  map = new FakeMap()
  store = new Store()
  tools = new Tools(map as unknown as MapLibre, store, fakeRenderer() as unknown as Renderer, () => [])
})

describe('placing', () => {
  test('a click puts the item down in the layer, then selects it', async () => {
    tools.setTool({ mode: 'place', properties: { kind: 'marker' } })
    await click(7.5, 48.5)
    const [item] = items()
    expect(item.geometry).toEqual({ type: 'Point', coordinates: [7.5, 48.5] })
    expect(item.properties.kind).toBe('marker')
    expect(tools.tool.mode).toBe('select')
    expect(tools.selected).toBe(item.id)
  })

  test('Shift + click places several: the tool stays on until a plain click', async () => {
    tools.setTool({ mode: 'place', properties: { kind: 'marker' } })
    await click(7.5, 48.5, true)
    await click(7.6, 48.5, true)
    expect(items()).toHaveLength(2)
    expect(tools.tool.mode).toBe('place')
    await click(7.7, 48.5)
    expect(items()).toHaveLength(3)
    expect(tools.tool.mode).toBe('select')
  })

  test('Shift + scroll makes the item being placed bigger', () => {
    tools.setTool({ mode: 'place', properties: { kind: 'marker' } })
    // Shift + three notches up (happy-dom's WheelEvent leaves these out).
    const wheel = Object.defineProperties(new Event('wheel', { cancelable: true }), {
      deltaY: { value: -300 },
      deltaX: { value: 0 },
      deltaMode: { value: 0 },
      shiftKey: { value: true }
    })
    map.container.dispatchEvent(wheel)
    const tool = tools.tool as { properties: { size?: number } }
    expect(tool.properties.size).toBeGreaterThan(1)
    expect(wheel.defaultPrevented).toBe(true)
  })
})

describe('drawing lines and areas', () => {
  test('a line: clicks, then a double-click (its repeated point dropped)', async () => {
    tools.setTool({ mode: 'line', points: [] })
    await click(0, 0)
    await click(1, 0)
    await click(1, 1)
    await click(1, 1)
    map.emit('dblclick', { preventDefault: vi.fn() })
    const [line] = items()
    expect(line.geometry).toEqual({
      type: 'LineString',
      coordinates: [
        [0, 0],
        [1, 0],
        [1, 1]
      ]
    })
    expect(tools.tool.mode).toBe('select')
  })

  test('an area closes on a click on its first point', async () => {
    tools.setTool({ mode: 'area', points: [] })
    for (const [lng, lat] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0.0001]
    ])
      await click(lng, lat)
    const [area] = items()
    expect(area.geometry.type).toBe('Polygon')
    expect((area.geometry as GeoJSON.Polygon).coordinates[0]).toHaveLength(5)
  })

  test("an area's point that would make it cross itself is refused", async () => {
    tools.setTool({ mode: 'area', points: [] })
    for (const [lng, lat] of [
      [0, 0],
      [1, 1],
      [1, 0],
      [0, 1]
    ])
      await click(lng, lat)
    expect((tools.tool as { points: unknown[] }).points).toHaveLength(3)
    expect(tools.message).toMatch(/cross/)
  })

  test("an area's point too close to another is refused", async () => {
    tools.setTool({ mode: 'area', points: [] })
    await click(0, 0)
    await click(0.005, 0)
    expect((tools.tool as { points: unknown[] }).points).toHaveLength(1)
    expect(tools.message).toMatch(/close/i)
  })

  test('Backspace takes the last point back; Escape stops, nothing made', async () => {
    tools.setTool({ mode: 'line', points: [] })
    await click(0, 0)
    await click(1, 0)
    key('Backspace')
    expect((tools.tool as { points: unknown[] }).points).toEqual([[0, 0]])
    key('Escape')
    expect(tools.tool.mode).toBe('select')
    expect(items()).toHaveLength(0)
  })
})

describe('graphics', () => {
  test('one with a fixed number of points finishes by itself', async () => {
    tools.setTool({
      mode: 'graphic',
      properties: { kind: 'graphic', sidc: 'G*G*GLP---****X' },
      points: [],
      min: 2,
      max: 2
    })
    await click(0, 0)
    await click(1, 0)
    expect(items()).toHaveLength(1)
    expect(tools.tool.mode).toBe('select')
  })

  test('Enter before its minimum says how many it needs', async () => {
    tools.setTool({
      mode: 'graphic',
      properties: { kind: 'graphic', sidc: 'G*T*B----****X' },
      points: [],
      min: 3,
      max: 3
    })
    await click(0, 0)
    await click(1, 0)
    key('Enter')
    expect(items()).toHaveLength(0)
    expect(tools.message).toMatch(/3/)
  })
})

describe('selecting, moving and deleting', () => {
  async function marker(lng = 0, lat = 0): Promise<UserFeature> {
    tools.setTool({ mode: 'place', properties: { kind: 'marker' } })
    await click(lng, lat)
    return items().at(-1)!
  }

  test('a click on an item selects it, elsewhere unselects; Shift-click adds', async () => {
    const a = await marker(0, 0)
    const b = await marker(1, 1)
    under(a)
    await click(0, 0)
    expect(tools.selection()).toEqual([a.id])
    under(b)
    await click(1, 1, true)
    expect(tools.selection()).toEqual([a.id, b.id])
    under(null)
    await click(5, 5)
    expect(tools.selection()).toEqual([])
  })

  test('Delete removes what is selected', async () => {
    const a = await marker()
    under(a)
    await click(0, 0)
    key('Delete')
    expect(items()).toHaveLength(0)
    expect(tools.selected).toBeNull()
  })

  test('a copied building stays where it is when dragged (its shape is the building)', async () => {
    const outline: GeoJSON.Polygon = {
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 0]
        ]
      ]
    }
    const id = store.addFeature(tools.activeLayer(), outline, { kind: 'building' })
    const building = store.layerOf(id)!.features.get(id)!
    under(building)
    await click(0.5, 0.5)
    map.emit('mousedown', at(0.5, 0.5))
    map.emit('mousemove', at(2, 2))
    map.emit('mouseup', {})
    expect(store.layerOf(id)!.features.get(id)!.geometry).toEqual(outline)
  })

  test('a selected item dragged moves, saved once on release', async () => {
    const a = await marker(0, 0)
    under(a)
    await click(0, 0)
    map.emit('mousedown', at(0, 0))
    map.emit('mousemove', at(0.5, 0.25))
    map.emit('mouseup', {})
    expect(store.layerOf(a.id)!.features.get(a.id)!.geometry).toEqual({
      type: 'Point',
      coordinates: [0.5, 0.25]
    })
    expect(map.dragPan.enable).toHaveBeenCalled()
  })

  test('a button released off the map ends the drag there', async () => {
    const a = await marker(0, 0)
    under(a)
    await click(0, 0)
    map.emit('mousedown', at(0, 0))
    map.emit('mousemove', at(0.5, 0.25))
    window.dispatchEvent(new MouseEvent('mouseup'))
    map.emit('mousemove', at(2, 2))
    expect(store.layerOf(a.id)!.features.get(a.id)!.geometry).toEqual({
      type: 'Point',
      coordinates: [0.5, 0.25]
    })
  })

  test("a line's point dragged by its handle", async () => {
    tools.setTool({ mode: 'line', points: [] })
    await click(0, 0)
    await click(1, 0)
    key('Enter')
    const line = items()[0]
    expect(tools.selected).toBe(line.id)
    map.layers.add('user_selection_vertex')
    map.found = (layers) =>
      layers?.includes('user_selection_vertex') ? [{ properties: { index: 1 } } as never] : []
    map.emit('mousedown', at(1, 0))
    map.emit('mousemove', at(2, 2))
    map.emit('mouseup', {})
    expect(
      (store.layerOf(line.id)!.features.get(line.id)!.geometry as GeoJSON.LineString).coordinates
    ).toEqual([
      [0, 0],
      [2, 2]
    ])
  })

  test('a click without a move changes nothing', async () => {
    const a = await marker(0, 0)
    under(a)
    await click(0, 0)
    const before = store.pending.length
    map.emit('mousedown', at(0, 0))
    map.emit('mouseup', {})
    expect(store.pending.length).toBe(before)
  })
})

describe('off', () => {
  test('while a past version is shown, clicks do nothing', async () => {
    store.view.past = { layers: new Map(), hidden: new Set(), situation: null }
    tools.setTool({ mode: 'place', properties: { kind: 'marker' } })
    await click(0, 0)
    expect(items()).toHaveLength(0)
    expect(tools.enabled).toBe(false)
  })
})

function shiftScroll(deltaY: number) {
  map.container.dispatchEvent(
    Object.defineProperties(new Event('wheel', { cancelable: true }), {
      deltaY: { value: deltaY },
      deltaX: { value: 0 },
      deltaMode: { value: 0 },
      shiftKey: { value: true }
    })
  )
}

describe('resizing', () => {
  test('Shift + scroll on a selected marker resizes it, kept as one change', async () => {
    tools.setTool({ mode: 'place', properties: { kind: 'marker' } })
    await click(0, 0)
    const id = tools.selected!
    shiftScroll(-200)
    tools.select(null) // anything else done keeps the resize
    expect(store.layerOf(id)!.features.get(id)!.properties.size).toBeGreaterThan(1)
  })
})
