import { describe, expect, it } from 'vitest'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { clickedLine, questionFor } from './whole-road.tsx'
import { ROADS_PREFIX } from './layers.ts'
import { RAILWAYS_PREFIX } from './rail-layers.ts'

const CLICK = [7.005, 48.0001]

/** What's asked for a clicked line running east from 7° E, 48° N. */
function asked(prefix: string, properties: Record<string, unknown>) {
  const feature = {
    layer: { id: `${prefix}line` },
    properties,
    geometry: {
      type: 'LineString',
      coordinates: [
        [7, 48],
        [7.01, 48]
      ]
    }
  } as unknown as MapGeoJSONFeature
  return Object.fromEntries(new URLSearchParams(questionFor(feature, CLICK)))
}
const AT = { lon: '7.005000', lat: '48.000000' }

describe('what is asked for all of a clicked road', () => {
  it('a street by its name, where it was clicked, even when it has a number', () => {
    expect(asked(ROADS_PREFIX, { kind_detail: 'secondary', name: 'Rue de Lyon', ref: 'D 83' })).toEqual({
      kind: 'street',
      name: 'Rue de Lyon',
      ...AT
    })
  })

  it('a motorway by its number, the first when it has two', () => {
    const motorway = { kind_detail: 'motorway', name: 'Autoroute des Cigognes', ref: 'A 35;E 25' }
    expect(asked(ROADS_PREFIX, motorway)).toEqual({ kind: 'road', ref: 'A 35', ...AT })
  })

  it('a road without a name by its number, or its sign’s', () => {
    expect(asked(ROADS_PREFIX, { kind_detail: 'tertiary', ref: 'D 21' }).ref).toBe('D 21')
    expect(asked(ROADS_PREFIX, { kind_detail: 'secondary', shield_text: 'D392' }).ref).toBe('D392')
  })

  it('a railway by its line’s code and name', () => {
    const line = { kind: 'rail', name: 'Ligne de Strasbourg-Ville à Saint-Louis', ref: '115000' }
    expect(asked(RAILWAYS_PREFIX, line)).toEqual({ kind: 'railway', name: line.name, ref: '115000', ...AT })
  })

  it('nothing for a road without either, a slip road, or another layer', () => {
    expect(asked(ROADS_PREFIX, { kind_detail: 'service' })).toEqual({})
    expect(asked(ROADS_PREFIX, { kind_detail: 'motorway_link', ref: 'A 35' })).toEqual({})
    expect(asked('power_', { name: 'Ligne' })).toEqual({})
  })
})

it('of paths without a name, one feature in the tiles, only the one clicked', () => {
  const near = [
    [7, 48],
    [7.01, 48]
  ]
  const far = [
    [7, 48.1],
    [7.01, 48.1]
  ]
  const paths = {
    layer: { id: `${ROADS_PREFIX}path` },
    properties: { kind_detail: 'path' },
    geometry: { type: 'MultiLineString', coordinates: [far, near] }
  } as unknown as MapGeoJSONFeature
  expect(clickedLine(paths, CLICK)?.coordinates).toEqual(near)
})
