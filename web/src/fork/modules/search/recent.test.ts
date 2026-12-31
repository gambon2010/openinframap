import { beforeEach, describe, expect, test, vi } from 'vitest'
import { recentSearches, rememberSearch } from './recent.ts'
import { RECENT_KEY, RECENT_MAX } from './search.constants.ts'
import type { SearchResult } from '../../../search/search.ts'

const account = vi.hoisted(() => ({ name: 'ann' }))
vi.mock('../../services/account.ts', () => ({ lastAccount: () => account.name }))

const picked = (name: string, longitude = 7.49): SearchResult => ({
  name,
  latitude: 48.54,
  longitude,
  score: 1
})

describe('recent searches', () => {
  beforeEach(() => {
    localStorage.clear()
    account.name = 'ann'
  })

  test('another account in the same browser has its own', () => {
    rememberSearch(picked('Molsheim'))
    account.name = 'bob'
    expect(recentSearches()).toEqual([])
  })

  test('the latest first; picking one again moves it up, not twice', () => {
    rememberSearch(picked('Molsheim'))
    rememberSearch(picked('Colmar'))
    rememberSearch(picked('Molsheim'))
    expect(recentSearches().map((r) => r.name)).toEqual(['Molsheim', 'Colmar'])
  })

  test('two places of one name are both kept', () => {
    rememberSearch(picked('Rue de la Gare', 7.49))
    rememberSearch(picked('Rue de la Gare', 7.75))
    expect(recentSearches()).toHaveLength(2)
  })

  test('only the last ones kept', () => {
    for (let i = 0; i < RECENT_MAX + 3; i++) rememberSearch(picked(`Place ${i}`))
    expect(recentSearches()).toHaveLength(RECENT_MAX)
    expect(recentSearches()[0].name).toBe(`Place ${RECENT_MAX + 2}`)
  })

  test('nothing stored, or something broken: none', () => {
    expect(recentSearches()).toEqual([])
    localStorage.setItem(`${RECENT_KEY}.ann`, '{"not": "a list"}')
    expect(recentSearches()).toEqual([])
  })
})
