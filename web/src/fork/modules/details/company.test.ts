import { describe, expect, test } from 'vitest'
import type { CompanyDetails } from '../../types.ts'
import { companyState, workforceText } from './company.ts'

const company = (opened: string | null, closed: string | null): CompanyDetails => ({
  siret: '33015351100028',
  legal_name: null,
  activity: null,
  address: null,
  opened,
  closed,
  head_office: true,
  workforce: null
})

describe('companyState', () => {
  test('open since the year it opened, or just open when not dated', () => {
    expect(companyState(company('2012-03-01', null))).toBe('Open since 2012')
    expect(companyState(company(null, null))).toBe('Open')
  })

  test('closed in a year, with the year it opened when known', () => {
    expect(companyState(company('1990-01-01', '1995-06-30'))).toBe('Closed in 1995 (opened in 1990)')
    expect(companyState(company(null, '1995-06-30'))).toBe('Closed in 1995')
  })
})

describe('workforceText', () => {
  test("INSEE's bands as ranges; an unknown band as given; none when not known", () => {
    expect(workforceText('00')).toBe('0')
    expect(workforceText('11')).toBe('10–19')
    expect(workforceText('53')).toBe('10,000+')
    expect(workforceText('99')).toBe('99')
    expect(workforceText(null)).toBeUndefined()
  })
})
