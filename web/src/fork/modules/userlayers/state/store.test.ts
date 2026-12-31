import { beforeEach, describe, expect, test, vi } from 'vitest'
import { Change, UserLayer } from '../model/model.ts'
import { Store } from './store.ts'
import { applyChange } from './changes.ts'

const at = '2026-10-30T10:00:00Z'
const point: GeoJSON.Point = { type: 'Point', coordinates: [7.75, 48.58] }
const account = vi.hoisted(() => ({ name: 'Ann' }))
vi.mock('../../../services/account.ts', () => ({
  accountName: async () => account.name,
  lastAccount: () => account.name
}))

/** The backend can't be reached (fetch fails as a browser's does). */
const unreachable = () => Promise.reject(new TypeError('Failed to fetch'))

describe('applyChange', () => {
  test('layers and features, in order', () => {
    const layers = new Map<string, UserLayer>()
    const changes: Change[] = [
      { op: 'layer_create', layer_id: 'a', data: { name: 'Grid', style: { locked: true } }, made_at: at },
      {
        op: 'feature_create',
        layer_id: 'a',
        feature_id: 'f1',
        data: { geometry: point, properties: { kind: 'marker' } },
        made_at: at
      },
      { op: 'layer_update', layer_id: 'a', data: { name: 'Grid 2' }, made_at: at },
      {
        op: 'feature_update',
        layer_id: 'a',
        feature_id: 'f1',
        data: { geometry: point, properties: { kind: 'marker', name: 'Here' } },
        made_at: at
      }
    ]
    for (const change of changes) applyChange(layers, change)
    const layer = layers.get('a')!
    expect(layer.name).toBe('Grid 2')
    expect(layer.style).toEqual({ locked: true }) // a rename keeps the style
    expect(layer.features.get('f1')?.properties.name).toBe('Here')

    applyChange(layers, { op: 'feature_delete', layer_id: 'a', feature_id: 'f1', made_at: at })
    expect(layer.features.size).toBe(0)
    applyChange(layers, { op: 'layer_delete', layer_id: 'a', made_at: at })
    expect(layers.size).toBe(0)
  })

  test('changes to a layer that is gone are ignored', () => {
    const layers = new Map<string, UserLayer>()
    applyChange(layers, { op: 'layer_update', layer_id: 'x', data: { name: 'Nope' }, made_at: at })
    applyChange(layers, {
      op: 'feature_create',
      layer_id: 'x',
      feature_id: 'f',
      data: { geometry: point, properties: { kind: 'marker' } },
      made_at: at
    })
    expect(layers.size).toBe(0)
  })
})

describe('Store', () => {
  let store: Store
  beforeEach(() => {
    localStorage.clear()
    store = new Store()
  })

  test('every edit is a pending change, kept in the browser', async () => {
    vi.stubGlobal('fetch', unreachable) // no server: the edits stay in this browser
    await store.load()
    vi.unstubAllGlobals()
    const layer = store.createLayer('Grid')
    const id = store.addFeature(layer, point, { kind: 'symbol', sidc: 'SFGPUCI--------' })
    expect(store.activeLayer).toBe(layer)
    expect(store.layerOf(id)?.id).toBe(layer)
    expect(store.pending.map((c) => c.op)).toEqual(['layer_create', 'feature_create'])
    expect(JSON.parse(localStorage.getItem('oim-userlayers-pending:Ann')!)).toHaveLength(2)
  })

  test('moving a feature to another layer: out of one, into the other', () => {
    const a = store.createLayer('A')
    const b = store.createLayer('B')
    const id = store.addFeature(a, point, { kind: 'marker', name: 'Pin' })
    store.moveFeatures([id], b)
    expect(store.layers.get(a)!.features.has(id)).toBe(false)
    expect(store.layers.get(b)!.features.get(id)?.properties.name).toBe('Pin')
    expect(store.pending.slice(-2).map((c) => [c.op, c.layer_id])).toEqual([
      ['feature_delete', a],
      ['feature_create', b]
    ])
  })

  test('moving to the same layer or a missing one does nothing', () => {
    const a = store.createLayer('A')
    const id = store.addFeature(a, point, { kind: 'marker' })
    const before = store.pending.length
    store.moveFeatures([id], a)
    store.moveFeatures([id], 'missing')
    expect(store.pending.length).toBe(before)
  })

  test('deleting the active layer picks another', () => {
    const a = store.createLayer('A')
    const b = store.createLayer('B')
    expect(store.activeLayer).toBe(b)
    store.deleteLayer(b)
    expect(store.activeLayer).toBe(a)
  })

  test('hiding a layer is remembered but is not a change', () => {
    const a = store.createLayer('A')
    const before = store.pending.length
    store.setHidden(a, true)
    expect(store.hidden.has(a)).toBe(true)
    expect(store.pending.length).toBe(before)
    expect(new Store().hidden.has(a)).toBe(true)
  })
})

describe('what Save would change', () => {
  test('changes that cancel out count for nothing', async () => {
    localStorage.clear()
    // The saved state, as the backend returns it.
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              last_save: 1,
              layers: [
                {
                  id: 'L',
                  name: 'Grid',
                  style: { color: '#d32f2f' },
                  features: [
                    { type: 'Feature', id: 'F', geometry: point, properties: { kind: 'marker', name: 'a' } }
                  ]
                }
              ]
            })
          )
      )
    )
    const store = new Store()
    await store.load()
    expect(store.unsavedCount).toBe(0)
    const style = store.layers.get('L')!.style
    store.updateLayer('L', { style: { ...style, locked: true } })
    expect(store.unsavedCount).toBe(1)
    store.updateLayer('L', { style: { ...style, locked: undefined } })
    expect(store.unsavedCount).toBe(0) // locked then unlocked
    expect(store.pending.length).toBe(2) // still there to undo
    store.undo()
    expect(store.unsavedCount).toBe(1)
    const feature = store.layers.get('L')!.features.get('F')!
    store.updateFeature('L', { ...feature, properties: { kind: 'marker', name: 'b' } })
    store.updateFeature('L', { ...feature, properties: { kind: 'marker', name: 'a' } })
    expect(store.unsavedCount).toBe(1) // only the lock
    vi.unstubAllGlobals()
  })
})

test('an update that changes nothing is not a change', () => {
  localStorage.clear()
  const store = new Store()
  const layer = store.createLayer('A')
  const id = store.addFeature(layer, point, { kind: 'marker', name: 'x' })
  const count = store.pending.length
  store.updateFeature(layer, structuredClone(store.layers.get(layer)!.features.get(id)!))
  store.updateLayer(layer, { name: 'A' })
  store.updateLayer(layer, { style: { ...store.layers.get(layer)!.style } })
  expect(store.pending.length).toBe(count)
})

describe('importing a file', () => {
  beforeEach(() => localStorage.clear())

  test('a new layer with its items, drawn into next; one undo takes it all back', () => {
    const store = new Store()
    const listener = vi.fn()
    store.onChange(listener)
    const items = Array.from({ length: 50 }, (_, i) => ({
      geometry: { type: 'Point', coordinates: [i, 0] } as GeoJSON.Point,
      properties: { kind: 'marker' as const, name: `p${i}` }
    }))
    const id = store.importLayer('depots', items)
    expect(store.layers.get(id)?.features.size).toBe(50)
    expect(store.activeLayer).toBe(id)
    // Shown once, not once per item.
    expect(listener.mock.calls.length).toBeLessThan(5)
    expect(JSON.parse(localStorage.getItem('oim-userlayers-pending:Ann')!)).toHaveLength(51)
    store.undo()
    expect(store.layers.has(id)).toBe(false)
  })
})

describe('kept in this browser', () => {
  // A page opening: nothing read yet (local.ts holds that for the whole page).
  let Fresh: typeof Store
  beforeEach(async () => {
    localStorage.clear()
    vi.resetModules()
    Fresh = (await import('./store.ts')).Store
  })

  test('a reload: the unsaved changes come back at load, before any made since', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ last_change: 0, layers: [] }) }))
    )
    // Kept by the page before the reload.
    localStorage.setItem(
      'oim-userlayers-pending:Ann',
      JSON.stringify([{ op: 'layer_create', layer_id: 'k', data: { name: 'Kept', style: {} }, made_at: at }])
    )
    const store = new Fresh()
    // Made before the kept ones were read: it mustn't overwrite them.
    store.createLayer('Since')
    expect(JSON.parse(localStorage.getItem('oim-userlayers-pending:Ann')!)).toHaveLength(1)
    await store.load()
    expect(store.pending.map((c) => c.data?.name)).toEqual(['Kept', 'Since'])
    expect([...store.layers.values()].map((l) => l.name).sort()).toEqual(['Kept', 'Since'])
    expect(JSON.parse(localStorage.getItem('oim-userlayers-pending:Ann')!)).toHaveLength(2)
    vi.unstubAllGlobals()
  })

  test('what one account left unsent waits for it, unseen by the next', async () => {
    vi.stubGlobal('fetch', unreachable)
    const anns = new Fresh()
    await anns.load()
    anns.createLayer('Draft')
    account.name = 'Bob'
    vi.resetModules()
    const bobs = new (await import('./store.ts')).Store()
    await bobs.load()
    expect(bobs.pending).toEqual([])
    account.name = 'Ann'
    vi.resetModules()
    const again = new (await import('./store.ts')).Store()
    await again.load()
    expect(again.pending.map((change) => change.data?.name)).toEqual(['Draft'])
    vi.unstubAllGlobals()
  })

  test("storage full: the page is told why, and told again when it's kept", async () => {
    const store = new Fresh()
    vi.stubGlobal('fetch', unreachable) // no server: kept in this browser only
    await store.load()
    vi.unstubAllGlobals()
    const heard = vi.fn()
    store.onChange(heard)
    const setItem = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    store.createLayer('Too big')
    await new Promise((r) => setTimeout(r, 0))
    expect(store.keepTrouble).toBe('QuotaExceededError')
    expect(heard).toHaveBeenCalled()
    setItem.mockRestore()
    store.createLayer('Fits')
    await new Promise((r) => setTimeout(r, 0))
    expect(store.keepTrouble).toBeNull()
  })
})
