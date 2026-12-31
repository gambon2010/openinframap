import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Place } from './backend.ts'
import { SavedPlaces } from './places.ts'

const downloading: Place = {
  id: 1,
  name: 'Sierentz',
  area: '2130-1430-1',
  days: [],
  missing: ['2026-12-11'],
  bytes: 0,
  may_delete: true,
  download: { running: true, done: 0, total: 1, trouble: null }
}
const done: Place = { ...downloading, days: ['2026-12-11'], missing: [], download: null }
const answer = (places: Place[]) => new Response(JSON.stringify({ writable: true, places }))

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

test('a download is followed to its end, though the backend missed an answer', async () => {
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(answer([downloading]))
    .mockRejectedValueOnce(new TypeError('restarting'))
    .mockResolvedValueOnce(answer([done]))
  const places = new SavedPlaces()
  await places.refresh()
  await vi.advanceTimersByTimeAsync(10_000)
  expect(places.all).toEqual([done])
  expect(fetch).toHaveBeenCalledTimes(3)
})
