// My layers on a printed map's legend (legend.ts): the statuses.
import { expect, test } from 'vitest'
import { userLegend } from './legend.ts'
import type { UserFeature, UserLayer } from '../model/model.ts'

const status = (id: string, state: 'damaged' | 'destroyed'): [string, UserFeature] => [
  id,
  {
    type: 'Feature',
    id,
    geometry: { type: 'Point', coordinates: [0, 0] },
    properties: {
      kind: 'status',
      name: id,
      status: { state, seen_at: '2026-12-23T10:00:00Z', about: { layer: 'sites', id: 1 } }
    }
  }
]
const ours: UserLayer = {
  id: 'l',
  name: 'Ours',
  style: {},
  features: new Map([status('a', 'damaged'), status('b', 'damaged'), status('c', 'destroyed')])
}
const everywhere = { contains: () => true }

test('each state once, with its badge; none when switched off', async () => {
  const [section] = await userLegend([ours], everywhere)
  expect(section.entries.map((e) => e.label)).toEqual(['Damaged', 'Destroyed'])
  expect(section.entries[0].svg).toContain('<svg')
  expect(await userLegend([ours], everywhere, () => false)).toEqual([])
})
