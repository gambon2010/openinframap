import { expect, test } from 'vitest'
import { matching } from './offers.ts'

const CHOICES = [
  { code: 'I', label: 'Hébergement et restauration' },
  { code: '55.10Z', label: 'Hôtels et hébergement similaire' },
  { code: '56.10A', label: 'Restauration traditionnelle' }
]
const found = (typed: string) => matching(CHOICES, typed).map(({ code }) => code)

test('every word typed, wherever it is, accents and capitals or not', () => {
  expect(found('hotel')).toEqual(['55.10Z'])
  expect(found('RESTAU trad')).toEqual(['56.10A'])
  expect(found('hebergement')).toEqual(['I', '55.10Z'])
})

test('a code; everything when nothing is typed', () => {
  expect(found('56.1')).toEqual(['56.10A'])
  expect(found('')).toHaveLength(3)
})
