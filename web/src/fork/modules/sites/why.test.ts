import { expect, test } from 'vitest'
import { basisLabel, siteNote } from './why.ts'

test("a site's rule and note are said in words, one not listed as it is", () => {
  expect(basisLabel('neighbour')).toBe('From the named military site beside it')
  expect(siteNote('ammunition_depot')).toBe('Perhaps an ammunition depot (not confirmed)')
  expect(basisLabel('new_rule')).toBe('new_rule')
})
