import { describe, expect, test } from 'vitest'
import type { BackendSearchResult, CompanyDetails } from '../../types.ts'
import { companyDescription } from './company.ts'

const found = (subtype: string | undefined, closed: string | null): BackendSearchResult => ({
  type: 'feature',
  kind: 'company',
  subtype,
  town: 'MOLSHEIM',
  company: { closed } as CompanyDetails
})

describe('companyDescription', () => {
  test('what it does and where', () => {
    expect(companyDescription(found('Boulangerie', null))).toBe('Boulangerie, MOLSHEIM')
  })

  test('a company with no known activity is a company', () => {
    expect(companyDescription(found(undefined, null))).toBe('Company, MOLSHEIM')
  })

  test('a closed one says when it closed', () => {
    expect(companyDescription(found('Boulangerie', '1995-06-30'))).toBe(
      'Boulangerie, MOLSHEIM · closed in 1995'
    )
  })
})
