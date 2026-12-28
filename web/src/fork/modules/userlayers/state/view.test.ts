import { describe, expect, test } from 'vitest'
import type { UserFeature, UserLayer } from '../model/model.ts'
import type { Situation } from './api.types.ts'
import { View } from './view.ts'

const past = (situation: Situation | null = null) => ({
  layers: new Map(),
  hidden: new Set<string>(),
  situation
})

const layer = (locked?: boolean): UserLayer => ({
  id: 'a',
  name: 'A',
  style: { locked },
  features: new Map()
})

test('live layers can be changed, unless locked; nothing in the past can', () => {
  const view = new View()
  expect(view.canEdit(layer())).toBe(true)
  expect(view.canEdit(layer(true))).toBe(false)
  expect(view.canEdit(undefined)).toBe(false)
  view.past = past()
  expect(view.live).toBe(false)
  expect(view.canEdit(layer())).toBe(false)
  view.past = null
  expect(view.canEdit(layer())).toBe(true)
})

describe('one item locked', () => {
  test("can't be changed, moved or deleted; the rest of its layer can", () => {
    const view = new View()
    const layer = { id: 'l', name: 'L', style: {}, features: new Map() } as never
    const free = {
      type: 'Feature',
      id: 'a',
      geometry: { type: 'Point', coordinates: [0, 0] },
      properties: { kind: 'marker' }
    } as never
    const locked = {
      type: 'Feature',
      id: 'b',
      geometry: { type: 'Point', coordinates: [0, 0] },
      properties: { kind: 'measure', locked: true }
    } as never
    expect(view.canEditItem(layer, free)).toBe(true)
    expect(view.canEditItem(layer, locked)).toBe(false)
    expect(view.canEdit(layer)).toBe(true)
  })
})

test('at a moment, only what is there then; in the past everything, or at the situation’s', () => {
  const view = new View()
  const item: UserFeature = {
    type: 'Feature',
    id: 'a',
    geometry: { type: 'Point', coordinates: [0, 0] },
    properties: { kind: 'marker', valid_from: '2026-12-28T10:00:00Z' }
  }
  expect(view.isThere(item)).toBe(true)
  view.moment = Date.parse('2026-12-28T09:00:00Z')
  expect(view.isThere(item)).toBe(false)
  expect(view.canEdit(layer())).toBe(true)
  view.past = past()
  expect(view.isThere(item)).toBe(true)
  view.past = past({ moment: '2026-12-28T09:00:00Z' } as Situation)
  expect(view.isThere(item)).toBe(false)
})
