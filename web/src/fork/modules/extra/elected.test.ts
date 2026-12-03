import { describe, expect, test } from 'vitest'
import type { BackendSearchResult, ElectedDetails } from '../../types.ts'
import { electedDescription } from './elected.ts'

const mandate = (subtype: string | undefined, more: Partial<ElectedDetails> = {}): BackendSearchResult => ({
  type: 'feature',
  kind: 'elected',
  subtype,
  town: 'Molsheim',
  elected: {
    person: '5f1e',
    kind: 'cm',
    area: 'Molsheim',
    label: 'Divers centre',
    label_code: 'LDVC',
    list_name: 'Molsheim Ensemble',
    list_votes_pct: 65.58,
    born: '1965',
    ...more
  }
})

describe('electedDescription', () => {
  test('their office, their commune, their list’s label', () => {
    expect(electedDescription(mandate('Maire'))).toBe('Maire, Molsheim · Divers centre')
  })

  test('a councillor without an office by what they are', () => {
    expect(electedDescription(mandate(undefined))).toBe('Municipal councillor, Molsheim · Divers centre')
  })

  test('a list without a label: none said', () => {
    expect(electedDescription(mandate('Maire', { label: null }))).toBe('Maire, Molsheim')
  })

  test('a community councillor by their community of communes', () => {
    const councillor = mandate(undefined, { kind: 'epci', area: 'Cc De La Region De Molsheim-Mutzig' })
    expect(electedDescription(councillor)).toBe(
      'Community councillor, Cc De La Region De Molsheim-Mutzig · Divers centre'
    )
  })

  test('a district councillor by their district', () => {
    const councillor = mandate(undefined, { kind: 'ca', area: 'Paris Centre', label: null })
    expect(electedDescription(councillor)).toBe('District councillor, Paris Centre')
  })
})
