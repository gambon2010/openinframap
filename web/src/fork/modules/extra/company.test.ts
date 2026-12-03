import { describe, expect, test } from 'vitest'
import type { BackendSearchResult, CompanyDetails } from '../../types.ts'
import { companyDescription, officerDescription } from './company.ts'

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

const person = (subtype: string | undefined, closed: string | null): BackendSearchResult => ({
  type: 'feature',
  kind: 'officer',
  subtype,
  town: 'MOLSHEIM',
  company: { closed } as CompanyDetails,
  officer: { company_name: 'SCI BOURLETT', activity: null, born: '1958-03' }
})

describe('officerDescription', () => {
  test('their role, of which company, where', () => {
    expect(officerDescription(person('Gérant', null))).toBe('Gérant of SCI BOURLETT, MOLSHEIM')
  })

  test("a role INPI's table doesn't name: an officer", () => {
    expect(officerDescription(person(undefined, null))).toBe('Officer of SCI BOURLETT, MOLSHEIM')
  })

  test('the company closed: when', () => {
    expect(officerDescription(person('Gérant', '1995-06-30'))).toBe(
      'Gérant of SCI BOURLETT, MOLSHEIM · closed in 1995'
    )
  })
})
