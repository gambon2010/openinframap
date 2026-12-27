import { expect, test } from 'vitest'
import { areasOf } from './layers.ts'

test('the areas a search is kept to: a circle round a point, an area closed', () => {
  const { features } = areasOf({ near: '7.75~48.58~5', inside: '7~48~8~48~8~49' })
  expect(features).toHaveLength(2)
  expect(features[1].geometry).toEqual({
    type: 'LineString',
    coordinates: [
      [7, 48],
      [8, 48],
      [8, 49],
      [7, 48]
    ]
  })
  expect(areasOf({ name: 'paul' }).features).toEqual([])
})
