import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { FeatureProps } from '../model/model.ts'
import { FakeServer } from './fake-server.ts'
import { Store } from './store.ts'
import { AT_ONCE_MS } from './settle.ts'

const point: GeoJSON.Point = { type: 'Point', coordinates: [7.751234567891, 48.58] }
const elsewhere: GeoJSON.Point = { type: 'Point', coordinates: [8, 49] }

let server: FakeServer
let ann: Person
let bob: Person

/** Someone with My layers open (each call as them: `fetch` is the page's). */
class Person {
  readonly store = new Store()
  constructor(private readonly name: string) {}

  async does<T>(what: (store: Store) => T | Promise<T>): Promise<T> {
    vi.stubGlobal('fetch', server.fetchAs(this.name))
    return what(this.store)
  }

  item = () => this.store.layers.get('L')?.features.get('F')

  edit(properties: Partial<FeatureProps>, geometry?: GeoJSON.Geometry) {
    const item = this.item()!
    this.store.updateFeature('L', {
      ...item,
      geometry: geometry ?? item.geometry,
      properties: { ...item.properties, ...properties }
    })
  }

  send = () => this.does((store) => store.save())
  hear = () => this.does((store) => store.refresh())
}

beforeEach(async () => {
  localStorage.clear()
  server = new FakeServer()
  const made_at = new Date().toISOString()
  server.apply('Ann', { op: 'layer_create', layer_id: 'L', data: { name: 'Units', style: {} }, made_at })
  const data = {
    geometry: elsewhere,
    properties: { kind: 'marker', name: 'Alpha', notes: 'n' } as FeatureProps
  }
  server.apply('Ann', { op: 'feature_create', layer_id: 'L', feature_id: 'F', data, made_at })
  ann = new Person('Ann')
  bob = new Person('Bob')
  await ann.does((store) => store.load())
  await bob.does((store) => store.load())
  return () => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

describe('sending', () => {
  test('an edit made while the last is on its way is kept, and sent next', async () => {
    let answer = () => {}
    server.gate = new Promise((resolve) => (answer = resolve))
    ann.edit({ name: 'one' })
    const sent = ann.send()
    await new Promise((resolve) => setTimeout(resolve))
    const second = ann.store.addFeature('L', point, { kind: 'marker' })
    ann.edit({ name: 'two' })
    answer()
    await sent
    expect(ann.item()!.properties.name).toBe('two')
    expect(ann.store.layerOf(second)).toBeDefined()
    await ann.send()
    expect(server.items.get('F')!.properties.name).toBe('two')
    expect(server.items.has(second)).toBe(true)
    expect(ann.store.hasUnsent).toBe(false)
    expect(ann.store.unsavedCount).toBe(0)
  })

  test("an answer lost on the way: sent again, it's nothing new", async () => {
    server.losesAnswers = true
    ann.edit({ name: 'one' }, point)
    ann.store.addFeature('L', point, { kind: 'marker' })
    await expect(ann.send()).rejects.toThrow('Failed to fetch')
    server.losesAnswers = false
    const logged = server.log.length
    await expect(ann.send()).rejects.toThrow() // changed meanwhile: by us
    expect(ann.store.pending).toEqual([])
    expect(ann.store.conflicts).toEqual([])
    expect(server.log).toHaveLength(logged)
  })

  test("a layer that can't be changed any more: its items are set aside, the rest is sent", async () => {
    const mine = ann.store.createLayer('Mine')
    ann.edit({ name: 'lost' })
    server.locked.add('L')
    await expect(ann.send()).rejects.toThrow("can't change")
    expect(ann.store.lost.map((item) => item.properties.name)).toEqual(['lost'])
    expect(ann.item()!.properties.name).toBe('Alpha')
    await ann.send()
    expect(server.layers.has(mine)).toBe(true)
  })

  test('an item moved to another layer, sent, undone, sent: back where it was', async () => {
    const other = ann.store.createLayer('Other')
    ann.store.moveFeatures(['F'], other)
    await ann.send()
    ann.store.undo()
    await ann.send()
    expect(server.itemsOf('L').map(({ id }) => id)).toEqual(['F'])
    expect(server.itemsOf(other)).toEqual([])
  })
})

describe('two at once', () => {
  test('different fields: both kept', async () => {
    ann.edit({ name: 'Bravo' })
    bob.edit({ notes: 'seen' })
    await ann.send()
    await expect(bob.send()).rejects.toThrow()
    await bob.send()
    await ann.hear()
    expect(ann.item()!.properties).toMatchObject({ name: 'Bravo', notes: 'seen' })
    expect(ann.store.replaced.notices).toEqual([])
  })

  test('the same field: the last one sent wins, the other is told and can put theirs back', async () => {
    ann.edit({ name: 'Bravo' })
    bob.edit({ name: 'Charlie' })
    await ann.send()
    await expect(bob.send()).rejects.toThrow()
    expect(bob.store.conflicts).toEqual([])
    await bob.send()
    await ann.hear()
    expect(ann.item()!.properties.name).toBe('Charlie')
    const [notice] = ann.store.replaced.notices
    expect(notice).toMatchObject({ by: 'Bob', fields: ['properties.name'] })
    ann.store.putBack(notice)
    await ann.send()
    expect(server.items.get('F')!.properties.name).toBe('Bravo')
  })

  test('one deletes what the other changes: deleted, told, and can be put back', async () => {
    ann.edit({ name: 'Bravo' })
    bob.store.deleteFeatures(['F'])
    await bob.send()
    await expect(ann.send()).rejects.toThrow()
    expect(ann.item()).toBeUndefined()
    const [notice] = ann.store.replaced.notices
    expect(notice).toMatchObject({ by: 'Bob', fields: [] })
    ann.store.putBack(notice)
    await ann.send()
    expect(server.itemsOf('L')[0].properties.name).toBe('Bravo')
  })

  test('what waited (a draft, offline) is asked about, nothing sent until chosen', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    bob.edit({ name: 'Charlie' })
    vi.setSystemTime(Date.now() + AT_ONCE_MS + 1000)
    ann.edit({ name: 'Bravo' })
    await ann.send()
    await bob.hear()
    expect(bob.store.conflicts.map(({ key }) => key)).toEqual(['feature:F'])
    await bob.hear()
    expect(bob.store.conflicts).toHaveLength(1)
    await bob.send()
    expect(server.items.get('F')!.properties.name).toBe('Bravo')
    bob.store.resolve('feature:F', 'theirs')
    expect(bob.item()!.properties.name).toBe('Bravo')
    expect(bob.store.pending).toEqual([])
  })

  test('a layer deleted under what you were adding: set aside', async () => {
    bob.store.addFeature('L', point, { kind: 'marker', name: 'new' })
    ann.store.deleteLayer('L')
    await ann.send()
    await bob.hear()
    expect(bob.store.lost.map((item) => item.properties.name)).toEqual(['new'])
    expect(bob.store.pending).toEqual([])
    expect(bob.store.replaced.notices).toEqual([])
  })

  test('a drag keeps the rename that came meanwhile', async () => {
    const from = bob.item()!
    ann.edit({ name: 'Bravo' })
    await ann.send()
    await bob.hear()
    bob.store.updateFrom(from, { ...from, geometry: point })
    expect(bob.item()!.properties.name).toBe('Bravo')
    expect(bob.item()!.geometry).toMatchObject({ coordinates: [7.751234568, 48.58] })
  })
})

describe('undo', () => {
  test("still there after someone else's change, and never theirs", async () => {
    ann.edit({ name: 'Bravo' })
    await ann.send()
    ann.edit({ notes: 'mine' }) // not sent yet
    await bob.hear()
    bob.edit({ size: 2 })
    await bob.send()
    await ann.hear()
    ann.store.undo()
    ann.store.undo()
    expect(ann.item()!.properties).toMatchObject({ name: 'Alpha', notes: 'n', size: 2 })
  })

  test('a field someone changed since stays theirs', async () => {
    ann.edit({ name: 'Bravo', notes: 'mine' })
    await ann.send()
    await bob.hear()
    bob.edit({ name: 'Charlie' })
    await bob.send()
    await ann.hear()
    ann.store.undo()
    expect(ann.item()!.properties).toMatchObject({ name: 'Charlie', notes: 'n' })
  })

  test("undoing isn't taken for someone replacing it", async () => {
    ann.edit({ name: 'Bravo' })
    await ann.send()
    ann.store.undo()
    await ann.send()
    expect(ann.store.replaced.notices).toEqual([])
  })
})
