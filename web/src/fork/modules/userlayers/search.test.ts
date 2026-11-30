// My layers' items found by the search box (search.ts).
import { expect, test } from 'vitest'
import { ItemSearch, findItems } from './search.ts'
import type { UserFeature, UserLayer } from './model/model.ts'

function item(id: string, name: string, geometry: GeoJSON.Geometry): UserFeature {
  return { type: 'Feature', id, geometry, properties: { kind: 'marker', name } }
}

function layer(id: string, name: string, items: UserFeature[]): UserLayer {
  return { id, name, style: {}, features: new Map(items.map((f) => [f.id, f])) }
}

const square: GeoJSON.Polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [7, 48],
      [7.1, 48],
      [7.1, 48.1],
      [7, 48.1],
      [7, 48]
    ]
  ]
}

const layers = [
  layer('a', 'Recon', [item('1', 'Pont de Kehl', { type: 'Point', coordinates: [7.8, 48.57] })]),
  layer('b', 'Logistics', [item('2', 'Dépôt nord', square), item('3', 'Pont sud', square)])
]

test('items by the words of their name, layer by layer, scored above the map’s results', () => {
  const found = findItems(layers, new Set(), 'pont')
  expect(found.map((f) => f.itemId)).toEqual(['1', '3'])
  expect(found[0].result.score).toBeGreaterThan(0.9)
  expect(found[0].result.score).toBeGreaterThan(found[1].result.score)
  expect(found[0].result.description).toBe('In Recon (My layers)')
})

test('an area found at a point inside it', () => {
  const [{ result }] = findItems(layers, new Set(), 'dépôt')
  expect(result.longitude).toBeGreaterThan(7)
  expect(result.longitude).toBeLessThan(7.1)
  expect(result.latitude).toBeGreaterThan(48)
  expect(result.latitude).toBeLessThan(48.1)
})

test('an item of a hidden layer says so; nothing for an empty query', () => {
  const [{ result }] = findItems(layers, new Set(['b']), 'dépôt')
  expect(result.description).toBe('In Logistics (My layers), hidden')
  expect(findItems(layers, new Set(), '  ')).toEqual([])
})

test('a picked result tells its item; before My layers are loaded, nothing', async () => {
  const search = new ItemSearch(() => ({ layers, hidden: new Set() }))
  const [result] = await search.search('kehl')
  expect(search.pickedItem(result)).toBe('1')
  expect(search.pickedItem({ name: 'Paul', latitude: 0, longitude: 0, score: 0.9 })).toBeUndefined()
  expect(await new ItemSearch(() => undefined).search('kehl')).toEqual([])
})
