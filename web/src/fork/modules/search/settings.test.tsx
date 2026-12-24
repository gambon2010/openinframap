import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, test } from 'vitest'
import { SearchSettings, closedCompaniesShown, nearKm } from './settings.tsx'
import { CLOSED_COMPANIES_KEY, NEAR_KM_DEFAULT, NEAR_KM_KEY } from './search.constants.ts'
import { withDistance } from './index.tsx'

describe('"near": its distance', () => {
  beforeEach(() => localStorage.removeItem(NEAR_KM_KEY))

  test('the default until set; a set one; one out of bounds not taken', async () => {
    expect(nearKm()).toBe(NEAR_KM_DEFAULT)
    render(<SearchSettings />)
    const field = screen.getByRole<HTMLInputElement>('spinbutton')
    const give = async (text: string) => {
      await userEvent.clear(field)
      await userEvent.type(field, `${text}{Enter}`)
      await userEvent.tab()
    }
    await give('5')
    expect(nearKm()).toBe(5)
    await give('5000')
    expect(nearKm()).toBe(5)
    expect(field.value).toBe('5')
  })
})

describe('closed companies', () => {
  beforeEach(() => localStorage.removeItem(CLOSED_COMPANIES_KEY))

  test('found at first; hidden once unticked; found again once ticked', async () => {
    expect(closedCompaniesShown()).toBe(true)
    render(<SearchSettings />)
    const box = screen.getByRole<HTMLInputElement>('checkbox')
    expect(box.checked).toBe(true)
    await userEvent.click(box)
    expect(box.checked).toBe(false)
    expect(closedCompaniesShown()).toBe(false)
    await userEvent.click(box)
    expect(closedCompaniesShown()).toBe(true)
  })
})

describe("a result's distance from the place asked for", () => {
  test('added to its description, or alone', () => {
    const found = { type: 'feature', kind: 'pharmacy', distance: { metres: 1584, from: 'Molsheim' } }
    expect(withDistance('Pharmacy, Dorlisheim', found)).toBe('Pharmacy, Dorlisheim · 1.58 km from Molsheim')
    expect(withDistance(undefined, found)).toBe('1.58 km from Molsheim')
    expect(withDistance('Village', { type: 'place' })).toBe('Village')
  })
})
