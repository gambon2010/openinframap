import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { CompanyDetails } from '../../types.ts'
import type { CompanyFound, CompanyOfficer } from './company.types.ts'
import { debugMode } from '../../services/debug-mode.ts'
import { searchDirectory } from '../../services/requests.ts'
import { CompanyCard, companyState, officerDetails } from './company.tsx'

const company = (opened: string | null, closed: string | null): CompanyDetails => ({
  siret: '33015351100028',
  legal_name: null,
  activity: null,
  address: null,
  opened,
  closed,
  head_office: true,
  rough: false,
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

const officer = (more: Partial<CompanyOfficer> = {}): CompanyOfficer => ({
  name: 'Paul BOEHLER',
  role: 'Gérant',
  role_code: '30',
  since: '2012-05-01',
  born: '1958-03',
  person: null,
  companies: null,
  head_office: null,
  ...more
})

describe('officerDetails', () => {
  afterEach(() => debugMode.set(false))

  test('a person: their role, since when, the year they were born', () => {
    expect(officerDetails(officer())).toBe(', gérant, since 2012 (born 1958)')
  })

  test('no dates: the role alone', () => {
    expect(officerDetails(officer({ since: null, born: null }))).toBe(', gérant')
  })

  test("a role INPI's table doesn't name: nothing said of it", () => {
    expect(officerDetails(officer({ role: null, since: null, born: null }))).toBe('')
  })

  test("debug on: INPI's role code too", () => {
    debugMode.set(true)
    expect(officerDetails(officer({ since: null, born: null }))).toBe(', gérant (30)')
  })
})

describe("the card's people", () => {
  afterEach(() => vi.unstubAllGlobals())

  const headOffice: CompanyFound = {
    type: 'feature',
    kind: 'company',
    name: 'HOLDING B',
    geometry: { coordinates: [7.5, 48.5] }
  }

  const card = (openCompany: (found: CompanyFound) => void, openManager = vi.fn()) =>
    render(
      <CompanyCard
        name="BOULANGERIE"
        activity={undefined}
        company={company(null, null)}
        openCompany={openCompany}
        openManager={openManager}
      />
    )
  const lines = () => [...document.querySelectorAll('.oim-company-people li')].map((li) => li.textContent)

  function backendWith(officers: CompanyOfficer[]) {
    const fetched = vi.fn<(url: string) => Promise<unknown>>(async () => ({
      ok: true,
      json: async () => officers
    }))
    vi.stubGlobal('fetch', fetched)
    return fetched
  }

  test("asked of its company (the SIRET's first nine digits), a line each", async () => {
    const holding = officer({
      name: 'HOLDING B',
      role: 'Président',
      since: null,
      born: null,
      head_office: headOffice
    })
    const fetched = backendWith([officer(), holding])
    card(vi.fn())
    expect(screen.getByRole('heading', { name: 'BOULANGERIE' })).toBeTruthy()
    await screen.findByRole('heading', { name: 'People' })
    expect(fetched).toHaveBeenCalledOnce()
    expect(fetched.mock.calls[0][0]).toMatch(/\/company\/330153511\/officers$/)
    expect(lines()).toEqual(['Paul BOEHLER, gérant, since 2012 (born 1958)', 'HOLDING B, président'])
  })

  test('a person opens their card, their other companies the map', async () => {
    backendWith([
      officer({ person: '-7', companies: 3 }),
      officer({ name: 'Luc', person: '8', companies: 1 })
    ])
    const openManager = vi.fn()
    const asked = vi.fn()
    searchDirectory.answer(asked)
    card(vi.fn(), openManager)
    await userEvent.click(await screen.findByRole('button', { name: 'Paul BOEHLER' }))
    expect(openManager).toHaveBeenCalledWith('-7', 'Paul BOEHLER')
    // Luc has no other.
    await userEvent.click(screen.getByRole('button', { name: /Other companies/ }))
    expect(asked).toHaveBeenCalledWith({
      filters: { run_by: '-7', state: 'all', head_offices: '1' },
      names: { 'run_by:-7': 'Paul BOEHLER' }
    })
  })

  test('a company running it opens its own card; someone without a number is no link', async () => {
    backendWith([officer(), officer({ name: 'HOLDING B', head_office: headOffice })])
    const open = vi.fn()
    card(open)
    await userEvent.click(await screen.findByRole('button', { name: 'HOLDING B' }))
    expect(open).toHaveBeenCalledWith(headOffice)
    expect(screen.queryByRole('button', { name: 'Paul BOEHLER' })).toBeNull()
  })

  test('debug switched on: the codes appear in the card shown', async () => {
    backendWith([officer({ since: null, born: null })])
    card(vi.fn())
    await waitFor(() => expect(lines()).toEqual(['Paul BOEHLER, gérant']))
    act(() => debugMode.set(true))
    expect(lines()).toEqual(['Paul BOEHLER, gérant (30)'])
    act(() => debugMode.set(false))
  })

  test('none known: no section', async () => {
    const fetched = backendWith([])
    card(vi.fn())
    await act(() => fetched.mock.results[0].value)
    expect(screen.queryByRole('heading', { name: 'People' })).toBeNull()
  })

  test('the backend out of reach: the card as it is', async () => {
    const fetched = vi.fn(() => Promise.reject(new TypeError('offline')))
    vi.stubGlobal('fetch', fetched)
    card(vi.fn())
    await waitFor(() => expect(fetched).toHaveBeenCalled())
    expect(screen.getByRole('heading', { name: 'BOULANGERIE' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'People' })).toBeNull()
  })
})
