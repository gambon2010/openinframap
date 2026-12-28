import { afterEach, expect, test, vi } from 'vitest'
import type { SavedChange } from '../model/model.ts'
import { Playback } from './playback.ts'

const point = (lon: number) => ({ type: 'Point', coordinates: [lon, 0] })

const made = (id: number, op: SavedChange['op'], feature_id: string | null, after: unknown): SavedChange =>
  ({
    id,
    op,
    layer_id: 'L',
    feature_id,
    after,
    author: 'Ann',
    saved_at: '2026-12-28T10:00:00Z',
    made_at: '2026-12-28T10:00:00Z'
  }) as SavedChange

const moved = (id: number, op: SavedChange['op'] = 'feature_update', item = 'f') =>
  made(id, op, item, { geometry: point(id), properties: { kind: 'marker' } })

/** A server with these changes, giving those since the one asked. */
function serve(log: SavedChange[]) {
  const asked: string[] = []
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url)
    const since = Number(url.split('since=')[1])
    const changes = log.filter((change) => change.id > since)
    return Promise.resolve(new Response(JSON.stringify({ changes, access: { L: 'view' } })))
  })
  return asked
}

const placeOf = (playback: Playback, position: number, item = 'f') =>
  playback.layersAt(position).get('L')?.features.get(item)?.geometry

afterEach(() => vi.unstubAllGlobals())

test('any position, back and forth, past the layers kept on the way', async () => {
  const start = [made(1, 'layer_create', null, { name: 'Units', style: {} }), moved(2, 'feature_create')]
  serve([...start, ...Array.from({ length: 1200 }, (_, at) => moved(at + 3))])
  const playback = new Playback()
  await playback.load()
  for (const position of [1202, 2, 1000, 999, 500, 1001])
    expect(placeOf(playback, position)).toEqual(point(position))
  expect(playback.layersAt(0).size).toBe(0)
  expect(playback.layersAt(1).get('L')?.access).toBe('view')
})

test('only what is new is fetched, all of it once access has changed', async () => {
  const log = [made(1, 'layer_create', null, { name: 'Units', style: {} })]
  const asked = serve(log)
  const playback = new Playback()
  await playback.load()
  log.push(moved(2, 'feature_create'))
  await playback.load()
  expect(playback.changes.map((change) => change.id)).toEqual([1, 2])
  expect(placeOf(playback, 2)).toEqual(point(2))
  playback.forget()
  await playback.load()
  expect(playback.changes).toHaveLength(2)
  expect(asked.map((url) => url.split('since=')[1])).toEqual(['0', '1', '0'])
})

test('the items a piece changed: as it left them, those deleted as they were', async () => {
  serve([
    made(1, 'layer_create', null, { name: 'Units', style: {} }),
    moved(2, 'feature_create', 'kept'),
    moved(3, 'feature_create', 'deleted'),
    moved(4, 'feature_update', 'kept'),
    made(5, 'feature_delete', 'deleted', null),
    moved(6, 'feature_create', 'brief'),
    made(7, 'feature_delete', 'brief', null),
    made(8, 'layer_delete', null, null)
  ])
  const playback = new Playback()
  await playback.load()
  const items = playback.changedItems({ from: 3, to: 7 })
  expect(items.map((item) => [item.id, item.geometry])).toEqual([
    ['kept', point(4)],
    ['deleted', point(3)]
  ])
  expect([...playback.asDeleted('L')!.features.keys()]).toEqual(['kept'])
  expect(playback.asDeleted('other')).toBeUndefined()
})
