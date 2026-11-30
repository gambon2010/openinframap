// A building copied with its floor plan: its card offers its floors (building.ts).
import { expect, test } from 'vitest'
import { building } from './building.ts'
import { shownFloor } from '../map/floors.ts'
import type { UserFeature } from '../model/model.ts'

const copy = (floors?: UserFeature['properties']['floors']): UserFeature => ({
  type: 'Feature',
  id: 'b1',
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0]
      ]
    ]
  },
  properties: { kind: 'building', ...(floors ? { floors } : {}) }
})

test('a chip a floor; clicked, that floor shown, clicked again, hidden', () => {
  const plan = { levels: [-1, 0, 2], pieces: { type: 'FeatureCollection' as const, features: [] } }
  const [row] = building.card!(
    copy(plan),
    () => {},
    () => {}
  )
  const chips = [...row.querySelectorAll('button')]
  expect(chips.map((c) => c.textContent)).toEqual(['-1', '0', '2'])
  chips[2].click()
  expect(shownFloor('b1')).toBe(2)
  ;[...row.querySelectorAll('button')][2].click()
  expect(shownFloor('b1')).toBeUndefined()
})

test('copied without a floor plan: no floors on its card', () => {
  expect(
    building.card!(
      copy(),
      () => {},
      () => {}
    )
  ).toEqual([])
})
