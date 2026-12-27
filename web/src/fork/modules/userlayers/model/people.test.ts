import { expect, test } from 'vitest'
import { initials, personColour } from './people.ts'

test.each([
  ['Alex Martin', 'AM'],
  ['alex', 'AL'],
  ['élodie-anne roy', 'ÉA'],
  ['…', '?']
])('%s: %s', (name, letters) => expect(initials(name)).toBe(letters))

test('a colour for each account, always one', () => {
  expect(personColour('5')).not.toBe(personColour('6'))
  expect(personColour('78')).toMatch(/^#/)
  expect(personColour('?')).toMatch(/^#/)
})
