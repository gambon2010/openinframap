import { expect, test } from 'vitest'
import type { SearchResult } from '../../../search/search.ts'
import { foundByProviders } from './unfinished.ts'

const colmar: SearchResult = { latitude: 48, longitude: 7, name: 'Colmar', score: 1 }
const found = (value: SearchResult[]) => ({ status: 'fulfilled', value }) as const
const failed = { status: 'rejected', reason: new Error('504') } as const

test('one provider failing leaves what the others found', () => {
  expect(foundByProviders([failed, found([colmar])])).toEqual([colmar])
})

test('nothing found is no results, unless a provider failed', () => {
  expect(foundByProviders([found([]), found([])])).toEqual([])
  expect(() => foundByProviders([failed, found([])])).toThrow('504')
})
