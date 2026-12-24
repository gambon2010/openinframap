import { describe, expect, test } from 'vitest'
import search, { dropDuplicates, focusSearchOnKey } from './index.tsx'
import type { SearchResult } from '../../../search/search.ts'

const result = (name: string, latitude: number, longitude: number, score: number): SearchResult => ({
  name,
  latitude,
  longitude,
  score
})

describe('dropDuplicates', () => {
  test('the same name within ~5 km: the first (best) one is kept', () => {
    const results = [
      result('Strasbourg', 48.58, 7.75, 0.9),
      result('strasbourg', 48.6, 7.76, 0.8),
      result('Strasbourg', 48.7, 7.75, 0.7),
      result('Kehl', 48.58, 7.81, 0.6)
    ]
    expect(dropDuplicates(results).map((r) => r.score)).toEqual([0.9, 0.7, 0.6])
  })

  test('points of interest of one name a street apart are all kept (two bakeries of a chain)', () => {
    const paul = (latitude: number, score: number): SearchResult => ({
      ...result('Paul', latitude, 7.75, score),
      backend: { type: 'feature', kind: 'poi' }
    })
    expect(dropDuplicates([paul(48.58, 0.9), paul(48.581, 0.8)])).toHaveLength(2)
  })
})

describe('result descriptions', () => {
  test('a point of interest: what it is, then its building and floor, else its town', () => {
    const paul = { type: 'feature', kind: 'poi', subtype: 'bakery', town: 'Molsheim' }
    expect(search.searchDescription!(paul)).toBe('Bakery, Molsheim')
    const inside = { ...paul, details: { building: 'Gare Montparnasse', floor: '0' } }
    expect(search.searchDescription!(inside)).toBe('Bakery, Gare Montparnasse, floor 0')
    // Nothing known of where: what it is alone.
    expect(search.searchDescription!({ type: 'feature', kind: 'poi', subtype: 'bakery' })).toBe('Bakery')
  })

  test('features: their kind and town', () => {
    expect(search.searchDescription!({ type: 'feature', kind: 'power_line', town: 'Duppigheim' })).toBe(
      'Power line, Duppigheim'
    )
    expect(search.searchDescription!({ type: 'feature', kind: 'something_new' })).toBe('something_new')
  })

  test('places: their kind', () => {
    expect(search.searchDescription!({ type: 'place', place_type: 'village' })).toBe('Village')
    // The countryside's in words, not OpenStreetMap's value.
    expect(search.searchDescription!({ type: 'place', place_type: 'isolated_dwelling' })).toBe('Lone house')
    expect(search.searchDescription!({ type: 'place', place_type: 'locality' })).toBe('Locality (lieu-dit)')
  })

  test("others: upstream's", () => {
    expect(search.searchDescription!({ type: 'substation' })).toBeUndefined()
  })
})

describe('the keys to the search box', () => {
  const box = () => document.querySelector<HTMLInputElement>('.oim-search-input')!
  const press = (target: Element, key: string, ctrlKey = false) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey, bubbles: true, cancelable: true }))

  test('/ and Ctrl+K put the cursor in it', () => {
    document.body.innerHTML = '<input class="oim-search-input"><div id="map"></div>'
    document.addEventListener('keydown', focusSearchOnKey)
    press(document.getElementById('map')!, '/')
    expect(document.activeElement).toBe(box())
    box().blur()
    press(document.getElementById('map')!, 'k', true)
    expect(document.activeElement).toBe(box())
    document.removeEventListener('keydown', focusSearchOnKey)
  })

  test('/ typed in another field stays there', () => {
    document.body.innerHTML = '<input class="oim-search-input"><input id="name">'
    document.addEventListener('keydown', focusSearchOnKey)
    const name = document.getElementById('name') as HTMLInputElement
    name.focus()
    press(name, '/')
    expect(document.activeElement).toBe(name)
    document.removeEventListener('keydown', focusSearchOnKey)
  })
})
