import { LngLatBounds } from 'maplibre-gl'
import { expect, test } from 'vitest'
import { reachLegend } from './legend.ts'
import type { Reach } from './reaches.ts'

const reach = (changes: Partial<Reach> = {}): Reach => ({
  picture: '/radio/reach/abc.png',
  bounds: [7, 48, 8, 49],
  steps: [
    { name: 'limit', from_db: 0, colour: '#ba9ee0', km2: 1 },
    { name: 'strong', from_db: 25, colour: '#4a148c', km2: 1 }
  ],
  reflected_km2: 0,
  cut_short: false,
  ...changes
})

test('the strengths, the strongest first, when a reach is in the printed area', () => {
  const labels = (area: LngLatBounds, drawn: Reach) =>
    reachLegend([drawn], area).flatMap(({ entries }) => entries.map(({ label }) => label))
  const here = new LngLatBounds([7.4, 48.4], [7.6, 48.6])
  expect(labels(here, reach())).toEqual(['Strong', 'At the limit'])
  expect(labels(here, reach({ reflected_km2: 3 }))).toContain('Only by reflection')
  expect(labels(new LngLatBounds([2, 48], [3, 49]), reach())).toEqual([])
})
