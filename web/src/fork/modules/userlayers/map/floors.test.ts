// My layers' copied buildings' floors (floors.ts).
import { expect, test } from 'vitest'
import { plansShown } from './floors.ts'
import type { UserFeature } from '../model/model.ts'

function piece(kind: string, low: number, high: number): GeoJSON.Feature {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [0, 0] },
    properties: { kind, level_low: low, level_high: high }
  }
}

const station: UserFeature = {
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
  properties: {
    kind: 'building',
    floors: {
      levels: [-1, 0, 1],
      pieces: {
        type: 'FeatureCollection',
        features: [piece('room', 0, 0), piece('stairs', -1, 1), piece('room', 1, 1)]
      }
    }
  }
}

test('a floor shown: the building’s cover, then the pieces on that floor, stairs on each they span', () => {
  const kinds = plansShown([{ item: station, level: 0 }]).features.map((f) => f.properties?.kind)
  expect(kinds).toEqual(['cover', 'room', 'stairs'])
  expect(plansShown([{ item: station, level: -1 }]).features.map((f) => f.properties?.kind)).toEqual([
    'cover',
    'stairs'
  ])
})

test('nothing shown: nothing drawn', () => {
  expect(plansShown([]).features).toEqual([])
})
