import { beforeEach, describe, expect, test, vi } from 'vitest'
import { FakeServer } from './fake-server.ts'
import { Sender } from './sender.ts'
import { Store } from './store.ts'

const point: GeoJSON.Point = { type: 'Point', coordinates: [7.75, 48.58] }

let server: FakeServer
let store: Store
let sender: Sender

/** What was asked and answered so far is done; `ms` later. */
const later = (ms = 0) => vi.advanceTimersByTimeAsync(ms)

beforeEach(async () => {
  localStorage.clear()
  vi.useFakeTimers()
  server = new FakeServer()
  vi.stubGlobal('fetch', server.fetchAs('Ann'))
  store = new Store()
  sender = new Sender(store)
  return () => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

describe('sent by themselves', () => {
  test('each change at once; those made meanwhile next, together', async () => {
    await store.load()
    let answer = () => {}
    server.gate = new Promise((resolve) => (answer = resolve))
    const layer = store.createLayer('Units')
    await later()
    expect(sender.state).toBe('sending')
    store.addFeature(layer, point, { kind: 'marker' })
    store.addFeature(layer, point, { kind: 'marker' })
    answer()
    await later()
    expect(server.log.map(({ op }) => op)).toEqual(['layer_create', 'feature_create', 'feature_create'])
    expect(sender.state).toBe('saved')
  })

  test("offline: kept, tried again after a while, at once when it's back", async () => {
    await store.load()
    server.down = true
    store.createLayer('Units')
    await later()
    expect(sender.state).toBe('offline')
    await later(1000) // the first try again
    expect(sender.state).toBe('offline')
    server.down = false
    await later(1000)
    expect(server.log).toHaveLength(0) // twice as long now
    sender.tryNow()
    await later()
    expect(server.log).toHaveLength(1)
    expect(sender.state).toBe('saved')
  })

  test('the server away when the page opens: its layers first, once back, then yours', async () => {
    server.apply('Bob', { op: 'layer_create', layer_id: 'L', data: { name: 'Bob' }, made_at: '' })
    server.down = true
    await store.load()
    store.createLayer('Units')
    server.down = false
    await later(1000)
    expect([...store.layers.values()].map(({ name }) => name)).toEqual(['Bob', 'Units'])
    expect(server.log).toHaveLength(2)
  })

  test('one change refused holds nothing else back', async () => {
    await store.load()
    const [mine, theirs] = [store.createLayer('Mine'), store.createLayer('Theirs')]
    await later()
    server.locked.add(theirs)
    server.down = true
    store.updateLayer(theirs, { name: 'No' })
    store.updateLayer(mine, { name: 'Yes' })
    await later()
    server.down = false
    sender.tryNow()
    await later()
    expect(server.layers.get(mine)!.name).toBe('Yes')
    expect(server.layers.get(theirs)!.name).toBe('Theirs')
    expect(sender.state).toBe('saved')
  })
})

describe('a draft', () => {
  test('nothing sent until published; the draft goes on after', async () => {
    await store.load()
    sender.setDraft(true)
    store.createLayer('Units')
    await later(60_000)
    expect(server.log).toHaveLength(0)
    expect(sender.state).toBe('draft')
    expect(await sender.publish()).toBe(true)
    expect(server.log).toHaveLength(1)
    store.createLayer('More')
    await later()
    expect(server.log).toHaveLength(1)
  })

  test('remembered in this browser; ended, its changes go', async () => {
    await store.load()
    sender.setDraft(true)
    expect(new Sender(store).draft).toBe(true)
    store.createLayer('Units')
    sender.setDraft(false)
    await later()
    expect(server.log).toHaveLength(1)
  })

  test("published while the server is away: said, and it's still a draft", async () => {
    await store.load()
    sender.setDraft(true)
    store.createLayer('Units')
    server.down = true
    expect(await sender.publish()).toBe(false)
    expect(sender.trouble).toBe('Failed to fetch')
    server.down = false
    await later(60_000)
    expect(server.log).toHaveLength(0)
    expect(sender.state).toBe('draft')
  })
})
