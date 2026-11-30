// A floor plan's names (floor-plan.ts).
import { expect, test } from 'vitest'
import { floorName } from './floor-plan.ts'

test('floors named as people say them', () => {
  const names = { ground: 'Ground floor', floor: 'Floor {{n}}', basement: 'Basement {{n}}' }
  expect(floorName(0, names)).toBe('Ground floor')
  expect(floorName(2, names)).toBe('Floor 2')
  expect(floorName(-1, names)).toBe('Basement 1')
})
