import { expect, test } from 'vitest'
import type { SavedChange } from './model.ts'
import { notCovered, situationPosition } from './situations.ts'
import type { Situation } from '../state/api.types.ts'

const situation = (more: Partial<Situation>) => ({ id: 1, name: 'x', change_id: 7, ...more }) as Situation

test('a situation includes its change and every earlier one', () => {
  const changes = [3, 5, 7, 9, 12].map((id) => ({ id }) as SavedChange)
  expect(situationPosition(changes, situation({}))).toBe(3)
  expect(situationPosition([], situation({}))).toBe(0)
})

test('the layers it does not cover are hidden; without a list, none is', () => {
  expect(notCovered(['a', 'b', 'c'], situation({ layers: ['a', 'gone'] }))).toEqual(new Set(['b', 'c']))
  expect(notCovered(['a', 'b'], situation({ layers: null }))).toEqual(new Set())
})
