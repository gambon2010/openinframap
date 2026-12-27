import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { PersonCard, monthText } from './person.tsx'

afterEach(() => vi.unstubAllGlobals())

const HEAD_OFFICE = {
  type: 'feature',
  name: 'LE FOURNIL',
  town: 'Molsheim',
  geometry: { coordinates: [7.5, 48.5] },
  company: { siret: '00000010000010', closed: '2020-01-01' }
}
const ANNE = {
  type: 'feature',
  town: 'Mutzig',
  officer: {
    person: '1',
    born: '1964-03',
    companies_count: 3,
    companies: [{ role: 'Gérant', head_office: HEAD_OFFICE }]
  }
}

const card = (openCompany = vi.fn()) =>
  render(<PersonCard name="Anne MARTIN" person="1" openCompany={openCompany} />)

test('when they were born, where they live, their companies, each opening its card', async () => {
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ANNE }))
  const openCompany = vi.fn()
  card(openCompany)
  await screen.findByRole('heading', { name: 'Companies (3)' })
  expect(screen.getByText('March 1964')).toBeTruthy()
  expect(screen.getByText('Mutzig')).toBeTruthy()
  expect(screen.getByRole('listitem').textContent).toBe('LE FOURNIL, Gérant, Molsheim, closed')
  expect(screen.getByText(/^2 more/)).toBeTruthy()
  // The only one there is: nothing more to show.
  expect(screen.queryByRole('button', { name: /map/ })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'LE FOURNIL' }))
  expect(openCompany).toHaveBeenCalledWith(HEAD_OFFICE)
})

test('the backend out of reach: their name alone', async () => {
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')))
  card()
  expect(await screen.findByRole('heading', { name: 'Anne MARTIN' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: /map/ })).toBeNull()
})

test('a month that is none is shown as registered', () => {
  expect(monthText('2000-13')).toBe('2000-13')
})
