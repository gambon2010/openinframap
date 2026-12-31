import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { commonBounds, coveredKm2 } from './common.ts'
import { clearZone } from './link.ts'
import { Reaches } from './reaches.ts'

const REACH = { picture: '/radio/reach/abc.png', bounds: [7, 48, 8, 49], steps: [], reflected_km2: 0 }
const answers = (...bodies: object[]) => {
  const fetched = vi.fn()
  for (const body of bodies) fetched.mockResolvedValueOnce({ ok: true, status: 200, json: async () => body })
  fetched.mockResolvedValue({ ok: true, status: 200, json: async () => ({ progress: 0.9 }) })
  vi.stubGlobal('fetch', fetched)
  return fetched
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('asked again until ready, once for two who follow it', async () => {
  const fetched = answers({ progress: 0.4 }, REACH)
  const reaches = new Reaches()
  reaches.follow('q')
  reaches.follow('q')
  await vi.advanceTimersByTimeAsync(0)
  expect(reaches.state('q')).toEqual({ progress: 0.4 })
  await vi.advanceTimersByTimeAsync(500)
  expect(reaches.ready('q')).toEqual(REACH)
  expect(fetched).toHaveBeenCalledTimes(2)
})

test('no longer followed: no longer asked, and asked anew when it is again', async () => {
  const fetched = answers()
  const reaches = new Reaches()
  const stop = reaches.follow('q')
  await vi.advanceTimersByTimeAsync(0)
  stop()
  await vi.advanceTimersByTimeAsync(5000)
  expect(fetched).toHaveBeenCalledTimes(1)
  reaches.follow('q')
  await vi.advanceTimersByTimeAsync(0)
  expect(fetched).toHaveBeenCalledTimes(2)
})

test('no terrain, and a failure asked again when next shown', async () => {
  const fetched = vi.fn().mockResolvedValueOnce({ ok: false, status: 404 })
  fetched
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValue({ ok: true, json: async () => REACH })
  vi.stubGlobal('fetch', fetched)
  const reaches = new Reaches()
  reaches.follow('sea')
  const stop = reaches.follow('q')
  await vi.advanceTimersByTimeAsync(0)
  expect(reaches.state('sea')).toEqual({ failed: 'no-terrain' })
  expect(reaches.state('q')).toEqual({ failed: 'unreachable' })
  stop()
  reaches.follow('q')
  await vi.advanceTimersByTimeAsync(0)
  expect(reaches.ready('q')).toEqual(REACH)
})

test('the ground two reaches share', () => {
  expect(
    commonBounds([
      [7, 48, 8, 49],
      [7.5, 48.5, 9, 50]
    ])
  ).toEqual([7.5, 48.5, 8, 49])
  expect(
    commonBounds([
      [7, 48, 8, 49],
      [8.5, 48, 9, 49]
    ])
  ).toBeNull()
})

test('the ground a picture covers: only what is drawn, smaller to the north', () => {
  const [drawn, empty] = [
    [0, 0, 0, 255],
    [0, 0, 0, 0]
  ]
  const degree = coveredKm2([...drawn, ...empty], 2, [0, -0.25, 1, 0.25])
  expect(degree).toBeCloseTo(55.66 ** 2, -1)
  expect(coveredKm2([...drawn, ...empty], 2, [0, 59.75, 1, 60.25])).toBeCloseTo(degree / 4, 0)
})

test('the zone to keep clear: widest halfway, narrower at a higher frequency', () => {
  // 60 % of the first Fresnel zone, 10 km at 446 MHz: 0.6 × √(0.672 × 5000 × 5000 / 10000).
  expect(clearZone(5000, 10_000, 446)).toBeCloseTo(24.6, 1)
  expect(clearZone(0, 10_000, 446)).toBe(0)
  expect(clearZone(5000, 10_000, 868)).toBeLessThan(18)
})
