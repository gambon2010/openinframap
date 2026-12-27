// Undo and redo in My layers (undo.ts), through the store: unsaved steps, saved ones, and
// those someone else has changed since.
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { revertFields } from './changes.ts'
import { FakeServer } from './fake-server.ts'
import { Store } from './store.ts'

const at = '2026-10-30T10:00:00Z'
const point: GeoJSON.Point = { type: 'Point', coordinates: [7.75, 48.58] }

describe('undo and redo', () => {
  let store: Store
  beforeEach(() => {
    localStorage.clear()
    store = new Store()
  })

  test('items changed and others added together: one step, told once', () => {
    const layer = store.createLayer('A')
    const id = store.addFeature(layer, point, { kind: 'marker', name: 'one' })
    const told = vi.fn()
    store.onChange(told)
    const names = () => [...store.layers.get(layer)!.features.values()].map((f) => f.properties.name)
    const renamed = {
      type: 'Feature' as const,
      id,
      geometry: point,
      properties: { kind: 'marker' as const, name: 'two' }
    }
    const another = { geometry: point, properties: { kind: 'marker' as const, name: 'three' } }
    store.updateFeatures([{ layerId: layer, feature: renamed }], [{ layerId: layer, feature: another }])
    expect(names()).toEqual(['two', 'three'])
    expect(told).toHaveBeenCalledTimes(1)
    store.undo()
    expect(names()).toEqual(['one'])
  })

  test('one change at a time, and back', () => {
    const layer = store.createLayer('A')
    const id = store.addFeature(layer, point, { kind: 'marker', name: 'one' })
    store.updateFeature(layer, {
      ...store.layers.get(layer)!.features.get(id)!,
      properties: { kind: 'marker', name: 'two' }
    })
    store.undo()
    expect(store.layers.get(layer)!.features.get(id)!.properties.name).toBe('one')
    store.undo()
    expect(store.layers.get(layer)!.features.has(id)).toBe(false)
    expect(store.canRedo).toBe(true)
    store.redo()
    store.redo()
    expect(store.layers.get(layer)!.features.get(id)!.properties.name).toBe('two')
    expect(store.canRedo).toBe(false)
  })

  test('something new after an undo: nothing left to redo', () => {
    const layer = store.createLayer('A')
    store.addFeature(layer, point, { kind: 'marker' })
    store.undo()
    store.addFeature(layer, point, { kind: 'marker' })
    expect(store.canRedo).toBe(false)
  })

  test('several items changed, moved or deleted at once: one undo each', () => {
    const a = store.createLayer('A')
    const b = store.createLayer('B')
    const ids = [1, 2, 3].map((n) => store.addFeature(a, point, { kind: 'marker', name: String(n) }))
    const count = store.pending.length
    store.updateFeatures(
      ids.map((id) => ({
        layerId: a,
        feature: { ...store.layers.get(a)!.features.get(id)!, properties: { kind: 'marker', name: 'x' } }
      }))
    )
    store.moveFeatures(ids, b)
    expect(store.layers.get(b)!.features.size).toBe(3)
    store.undo() // the move
    expect(store.layers.get(a)!.features.size).toBe(3)
    expect([...store.layers.get(a)!.features.values()].every((f) => f.properties.name === 'x')).toBe(true)
    store.undo() // the change
    expect([...store.layers.get(a)!.features.values()].map((f) => f.properties.name)).toEqual(['1', '2', '3'])
    expect(store.pending.length).toBe(count)
    store.deleteFeatures(ids)
    expect(store.layers.get(a)!.features.size).toBe(0)
    store.undo()
    expect(store.layers.get(a)!.features.size).toBe(3)
  })
})

describe('undo after a save', () => {
  let server: FakeServer
  beforeEach(() => {
    localStorage.clear()
    server = new FakeServer()
    vi.stubGlobal('fetch', server.fetchAs('me'))
    return () => vi.unstubAllGlobals()
  })

  test('takes back saved steps with new changes, without touching the server', async () => {
    const store = new Store()
    await store.load()
    const layer = store.createLayer('A')
    const id = store.addFeature(layer, point, { kind: 'marker', name: 'one' })
    await store.save()
    store.updateFeature(layer, {
      ...store.layers.get(layer)!.features.get(id)!,
      properties: { kind: 'marker', name: 'two' }
    })
    await store.save()
    const sent = server.log.length

    store.undo() // the rename, saved
    expect(store.layers.get(layer)!.features.get(id)!.properties.name).toBe('one')
    expect(store.pending.map((c) => c.op)).toEqual(['feature_update'])
    expect(store.unsavedCount).toBe(1)
    store.undo() // the new item, saved
    expect(store.layers.get(layer)!.features.has(id)).toBe(false)
    expect(store.pending.map((c) => c.op)).toEqual(['feature_update', 'feature_delete'])
    expect(server.log.length).toBe(sent) // nothing sent until Save

    store.redo()
    expect(store.layers.get(layer)!.features.get(id)!.properties.name).toBe('one')
    expect(store.pending.length).toBe(1)
    await store.save()
    expect(server.log.at(-1)!.op).toBe('feature_update')
    // The undo is saved: the next one goes on from there, to the new layer.
    store.undo()
    expect(store.layers.get(layer)!.features.has(id)).toBe(false)
    store.undo()
    expect(store.layers.has(layer)).toBe(false)
    expect(store.canUndo).toBe(false)
  })

  test('a deleted layer comes back with its items', async () => {
    const store = new Store()
    await store.load()
    const layer = store.createLayer('A')
    store.addFeature(layer, point, { kind: 'marker' })
    store.addFeature(layer, point, { kind: 'marker' })
    store.updateLayer(layer, { name: 'B' })
    await store.save()
    store.deleteLayer(layer)
    await store.save()
    store.undo()
    expect(store.layers.get(layer)!.name).toBe('B')
    expect(store.layers.get(layer)!.features.size).toBe(2)
    expect(store.pending.map((c) => c.op)).toEqual(['layer_create', 'feature_create', 'feature_create'])
  })

  test('discarding puts the undone saved steps back', async () => {
    const store = new Store()
    await store.load()
    const layer = store.createLayer('A')
    await store.save()
    store.undo()
    expect(store.layers.has(layer)).toBe(false)
    await store.discard()
    expect(store.layers.has(layer)).toBe(true)
    expect(store.canUndo).toBe(true)
    store.undo()
    expect(store.layers.has(layer)).toBe(false)
  })

  test('unsaved changes are undone first', async () => {
    const store = new Store()
    await store.load()
    const layer = store.createLayer('A')
    await store.save()
    store.updateLayer(layer, { name: 'B' })
    store.undo()
    expect(store.pending.length).toBe(0)
    expect(store.layers.get(layer)!.name).toBe('A')
    store.undo()
    expect(store.layers.has(layer)).toBe(false)
  })
})

describe('undo after a save puts back only what that step changed', () => {
  test('revertFields', () => {
    const before = { name: 'A', sidc: 'x', modifiers: { T: '1', H: 'h' } }
    const after = { name: 'A', sidc: 'y', modifiers: { T: '1', H: 'h2', W: 'w' } }
    // Someone else renamed it and changed T since.
    const now = { name: 'B', sidc: 'y', modifiers: { T: '2', H: 'h2', W: 'w' }, notes: 'n' }
    expect(revertFields(before, after, now)).toEqual({
      name: 'B',
      sidc: 'x',
      modifiers: { T: '2', H: 'h' },
      notes: 'n'
    })
  })

  test("a colleague's newer rename stays when a move is undone", async () => {
    localStorage.clear()
    const server = new FakeServer()
    vi.stubGlobal('fetch', server.fetchAs('me'))
    const store = new Store()
    await store.load()
    const layer = store.createLayer('A')
    const id = store.addFeature(layer, point, { kind: 'marker', name: 'one' })
    await store.save()
    const moved: GeoJSON.Point = { type: 'Point', coordinates: [8, 49] }
    store.updateFeature(layer, { ...store.layers.get(layer)!.features.get(id)!, geometry: moved })
    await store.save()
    // A colleague renames it; we hear of it.
    server.apply('Bob', {
      op: 'feature_update',
      layer_id: layer,
      feature_id: id,
      data: { geometry: moved, properties: { kind: 'marker', name: 'renamed' } },
      made_at: at
    })
    await store.refresh()
    store.undo()
    const feature = store.layers.get(layer)!.features.get(id)!
    expect(feature.geometry).toEqual(point) // the move undone
    expect(feature.properties.name).toBe('renamed') // their rename kept
    vi.unstubAllGlobals()
  })
})
