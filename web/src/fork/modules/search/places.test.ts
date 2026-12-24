import { describe, expect, test, vi } from 'vitest'
import type { Map } from 'maplibre-gl'
import { fitExtent, placeDescription } from './places.ts'
import { dropDuplicates } from './index.tsx'
import type { SearchResult } from '../../../search/search.ts'

const found = (kind: string, more: object = {}) => ({ type: 'feature', kind, ...more })

describe('placeDescription', () => {
  test('a street and its town; a path is a path', () => {
    expect(placeDescription(found('street', { subtype: 'residential', town: 'Molsheim' }))).toBe(
      'Street, Molsheim'
    )
    expect(placeDescription(found('street', { subtype: 'footway', town: 'Molsheim' }))).toBe('Path, Molsheim')
  })

  test('waters by their sort: a river, a canal, else a stream; a lake', () => {
    expect(placeDescription(found('waterway', { subtype: 'river' }))).toBe('River')
    expect(placeDescription(found('waterway', { subtype: 'canal' }))).toBe('Canal')
    expect(placeDescription(found('waterway', { subtype: 'ditch' }))).toBe('Stream')
    expect(placeDescription(found('water', { town: 'Gérardmer' }))).toBe('Lake, Gérardmer')
  })

  test('a peak with its altitude, or without when it is not mapped', () => {
    expect(placeDescription(found('peak', { detail: '4102', town: 'Pelvoux' }))).toBe(
      'Peak · 4102 m, Pelvoux'
    )
    expect(placeDescription(found('pass', { detail: null }))).toBe('Pass')
  })

  test('a commune by its INSEE code, a postcode, a neighbourhood in its town', () => {
    expect(placeDescription(found('commune', { detail: '67482' }))).toBe('Commune · INSEE 67482')
    expect(placeDescription(found('postcode', { detail: '67000' }))).toBe('Postcode 67000')
    expect(placeDescription(found('neighbourhood', { town: 'Strasbourg' }))).toBe('Neighbourhood, Strasbourg')
  })

  test('an Army unit at its garrison', () => {
    expect(placeDescription(found('military_unit', { detail: 'Camp Raffalli', town: 'Calvi' }))).toBe(
      'Army unit · at Camp Raffalli, Calvi'
    )
  })

  test('found by its OpenStreetMap or Wikidata id: the id it was found by', () => {
    expect(placeDescription(found('osm_id', { detail: 'way 4487769' }))).toBe('OpenStreetMap way 4487769')
    expect(placeDescription(found('osm_id', { detail: 'Wikidata Q42' }))).toBe('Wikidata Q42')
  })

  test('a natural feature by its sort, a forest a wood', () => {
    expect(placeDescription(found('nature', { subtype: 'wood', town: 'Haguenau' }))).toBe(
      'Forest, wood, Haguenau'
    )
    expect(placeDescription(found('nature', { subtype: 'cave_entrance' }))).toBe('Cave')
    expect(placeDescription(found('nature', { subtype: 'scree' }))).toBe('Natural feature')
  })

  test('a distance marker or an exit and its town; a railway point with its line', () => {
    expect(placeDescription(found('road_marker', { town: 'Molsheim' }))).toBe('Distance marker, Molsheim')
    expect(placeDescription(found('motorway_exit', {}))).toBe('Motorway exit')
    expect(placeDescription(found('level_crossing', { detail: 'LGV Est', town: 'Vendenheim' }))).toBe(
      'Level crossing · LGV Est, Vendenheim'
    )
    expect(placeDescription(found('rail_marker', { detail: null }))).toBe('Railway kilometre point')
  })

  test('an IGN sheet with its edition, or without when not known', () => {
    expect(placeDescription(found('map_sheet', { detail: '2019' }))).toBe('IGN 1:25 000 sheet · 2019 edition')
    expect(placeDescription(found('map_sheet', { detail: null }))).toBe('IGN 1:25 000 sheet')
  })

  test('an address in its postcode and town', () => {
    expect(placeDescription(found('address', { town: '67120 Molsheim' }))).toBe('Address, 67120 Molsheim')
  })

  test('anything else is not one of these', () => {
    expect(placeDescription(found('power_line'))).toBeUndefined()
  })
})

describe('fitExtent', () => {
  test('a result with an extent: the map fitted to it', () => {
    const fitBounds = vi.fn()
    fitExtent(found('street', { extent: [7.48, 48.53, 7.5, 48.55] }), { fitBounds } as unknown as Map)
    expect(fitBounds.mock.calls[0][0]).toEqual([
      [7.48, 48.53],
      [7.5, 48.55]
    ])
  })

  test('a point (a peak) or no backend result: the map is left to fly to it', () => {
    const fitBounds = vi.fn()
    fitExtent(found('peak', { extent: null }), { fitBounds } as unknown as Map)
    fitExtent(undefined, { fitBounds } as unknown as Map)
    expect(fitBounds).not.toHaveBeenCalled()
  })
})

describe('dropDuplicates', () => {
  test('two streets of one name in neighbouring communes are both kept', () => {
    const street = (longitude: number, score: number): SearchResult => ({
      name: 'Rue de la Gare',
      latitude: 48.54,
      longitude,
      score,
      backend: { type: 'feature', kind: 'street' }
    })
    expect(dropDuplicates([street(7.49, 0.9), street(7.52, 0.8)])).toHaveLength(2)
  })

  test('one address in two neighbouring communes is kept twice', () => {
    const address = (longitude: number): SearchResult => ({
      name: '12 Rue de la Gare',
      latitude: 48.54,
      longitude,
      score: 1,
      backend: { type: 'feature', kind: 'address' }
    })
    expect(dropDuplicates([address(7.49), address(7.52)])).toHaveLength(2)
  })
})
