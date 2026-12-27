import { describe, expect, it } from 'vitest'
import type { BackendSearchResult } from '../../types.ts'
import { resultQuestion } from './whole-result.ts'

const question = (backend: Partial<BackendSearchResult>) =>
  resultQuestion({
    name: 'La Bruche',
    latitude: 48.5,
    longitude: 7.5,
    score: 1,
    backend: { type: 'feature', source: 'osm', ...backend }
  })
const extent: [number, number, number, number] = [7, 48, 8, 49]

describe('a search result asked for whole', () => {
  it('a river, by its name where the result is', () => {
    expect(question({ kind: 'waterway', extent })).toBe(
      'kind=waterway&lon=7.500000&lat=48.500000&name=La+Bruche'
    )
  })

  it('not a cave (a point), nor a company', () => {
    expect(question({ kind: 'nature' })).toBe('')
    expect(question({ kind: 'company', source: 'sirene', extent })).toBe('')
  })
})
