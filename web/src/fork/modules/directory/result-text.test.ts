import { expect, test } from 'vitest'
import type { FoundResult } from './backend.ts'
import { detailsOf, keyOf, notesOf } from './result-text.ts'

const result = (more: object) =>
  ({ type: 'feature', name: '', geometry: { coordinates: [7, 48] }, ...more }) as FoundResult

const manager = (companies_count: number) =>
  result({
    officer: {
      person: '-7',
      born: '1964-03',
      companies_count,
      companies: [
        { role: 'Gérant', head_office: { name: 'LE FOURNIL', company: { address: '1 rue du Four' } } }
      ]
    }
  })

test('someone running companies: the one they are drawn at, how many more', () => {
  expect(detailsOf(manager(4))).toBe('Gérant, LE FOURNIL and 3 more · born 1964')
  expect(detailsOf(manager(1))).toBe('Gérant, LE FOURNIL · born 1964')
  expect(notesOf(manager(1))).toBe('Gérant, LE FOURNIL\nborn 1964\n1 rue du Four')
  expect(keyOf(manager(1))).toBe('-7')
})

test('an elected official: their office, else what they are', () => {
  const elected = { person: '9', kind: 'cm', area: 'Molsheim', born: '1970' }
  expect(detailsOf(result({ subtype: 'Maire', elected }))).toBe('Maire, Molsheim · born 1970')
  expect(detailsOf(result({ elected }))).toBe('Municipal councillor, Molsheim · born 1970')
})

test('a company closed for good says so', () => {
  const company = { siret: '1', address: '1 rue du Four', closed: '2020-01-01' }
  expect(detailsOf(result({ subtype: 'Boulangerie', company }))).toBe('Boulangerie · 1 rue du Four · closed')
})
