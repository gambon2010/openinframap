import { beforeEach, describe, expect, test } from 'vitest'
import { closedCompaniesShown, nearKm, searchSettings } from './settings.ts'
import { CLOSED_COMPANIES_KEY, NEAR_KM_DEFAULT, NEAR_KM_KEY } from './search.constants.ts'
import { withDistance } from './index.ts'

describe('"near": its distance', () => {
  beforeEach(() => localStorage.removeItem(NEAR_KM_KEY))

  test('the default until set; a set one; one out of bounds not taken', () => {
    expect(nearKm()).toBe(NEAR_KM_DEFAULT)
    const section = searchSettings()
    const input = section.el.querySelector('input')!
    input.value = '5'
    input.dispatchEvent(new Event('change'))
    expect(nearKm()).toBe(5)
    input.value = '5000'
    input.dispatchEvent(new Event('change'))
    expect(nearKm()).toBe(5)
    expect(input.value).toBe('5')
  })
})

describe('closed companies', () => {
  beforeEach(() => localStorage.removeItem(CLOSED_COMPANIES_KEY))

  test('found at first; hidden once unticked; found again once ticked', () => {
    expect(closedCompaniesShown()).toBe(true)
    const section = searchSettings()
    section.refresh()
    const box = section.el.querySelector<HTMLInputElement>('input[type=checkbox]')!
    expect(box.checked).toBe(true)
    box.checked = false
    box.dispatchEvent(new Event('change'))
    expect(closedCompaniesShown()).toBe(false)
    box.checked = true
    box.dispatchEvent(new Event('change'))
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
