import { expect, test } from 'vitest'
import type { UserFeature, UserLayer } from './model.ts'
import { type Period, datesOf, hasDates, isNever, isThereAt, onlyThere, turningAt } from './period.ts'

const [MONDAY, TUESDAY, WEDNESDAY] = ['2026-12-28T10:00:00Z', '2026-12-29T10:00:00Z', '2026-12-30T10:00:00Z']
const at = (date: string) => Date.parse(date)

const item = (id: string, period: Period = {}): UserFeature => ({
  type: 'Feature',
  id,
  geometry: { type: 'Point', coordinates: [0, 0] },
  properties: { kind: 'marker', ...period }
})

test('there from its start, gone at its end; always without dates', () => {
  const period = { valid_from: MONDAY, valid_to: TUESDAY }
  expect([MONDAY, TUESDAY].map((date) => isThereAt(period, at(date)))).toEqual([true, false])
  expect(isThereAt(period, at(MONDAY) - 1)).toBe(false)
  expect(isThereAt({ valid_from: TUESDAY }, at(WEDNESDAY))).toBe(true)
  expect(isThereAt({ valid_to: TUESDAY }, at(MONDAY))).toBe(true)
  expect(isThereAt({}, at(MONDAY))).toBe(true)
  // Not a date (a file from elsewhere): as none.
  expect(isThereAt({ valid_from: 'soon' }, at(MONDAY))).toBe(true)
  expect(hasDates({ valid_from: 'soon' })).toBe(false)
})

test('one that ends before it begins is never there', () => {
  expect(isNever({ valid_from: TUESDAY, valid_to: MONDAY })).toBe(true)
  expect(isNever({ valid_from: MONDAY, valid_to: MONDAY })).toBe(true)
  expect(isNever({ valid_from: MONDAY, valid_to: TUESDAY })).toBe(false)
  expect(isNever({ valid_from: MONDAY })).toBe(false)
})

test('only what is there; the same layers when everything is', () => {
  const features = [item('always'), item('later', { valid_from: TUESDAY })]
  const layer: UserLayer = {
    id: 'a',
    name: 'A',
    style: {},
    features: new Map(features.map((f) => [f.id, f]))
  }
  const layers = new Map([['a', layer]])
  const there = (date: string) => onlyThere(layers, (f) => isThereAt(f.properties, at(date)))
  expect([...there(MONDAY).get('a')!.features.keys()]).toEqual(['always'])
  expect(there(TUESDAY)).toBe(layers)
  expect(layer.features.size).toBe(2)
})

test('the dates in order, each once, and what turns at one', () => {
  const [first, second] = [
    item('1', { valid_from: TUESDAY, valid_to: WEDNESDAY }),
    item('2', { valid_from: MONDAY, valid_to: TUESDAY })
  ]
  const all = [first, second, item('3')]
  expect(datesOf(all)).toEqual([MONDAY, TUESDAY, WEDNESDAY].map(at))
  expect(turningAt(all, at(TUESDAY))).toEqual({ begins: [first], ends: [second] })
})
