import { expect, test } from 'vitest'
import type { UserFeature, UserLayer } from '../model/model.ts'
import { othersItems, signed } from './others.ts'

const line: UserFeature = {
  type: 'Feature',
  id: 'F',
  geometry: {
    type: 'LineString',
    coordinates: [
      [7, 48],
      [7.5, 49],
      [8, 48]
    ]
  },
  properties: { kind: 'drawing' }
}
const layers = new Map<string, UserLayer>([
  ['L', { id: 'L', name: 'L', style: {}, features: new Map([['F', line]]) } as UserLayer]
])
const people = [{ id: '5', name: 'Alex', selected: ['F', 'gone'].map((item) => ({ layer: 'L', item })) }]

test('what they have selected: only what is there and shown', () => {
  expect(othersItems(people, layers, new Set()).map(({ feature }) => feature.id)).toEqual(['F'])
  expect(othersItems(people, layers, new Set(['L']))).toEqual([])
})

test('outlined in their colour, the name at the top', () => {
  const [item] = othersItems(people, layers, new Set())
  const [outline, name] = signed([line], item)
  expect(outline.properties).toEqual({ colour: item.colour })
  expect(name.geometry).toEqual({ type: 'Point', coordinates: [7.5, 49] })
  expect(name.properties).toEqual({ colour: item.colour, name: 'Alex' })
  const point: GeoJSON.Feature = { ...line, geometry: { type: 'Point', coordinates: [7, 48] } }
  expect(signed([point], item)[1].geometry).toEqual(point.geometry)
})
