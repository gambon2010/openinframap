import { readFileSync } from 'node:fs'
import { describe as group, expect, test } from 'vitest'
import {
  ABOUT_ELECTED,
  ABOUT_MANAGER,
  NOT_NARROWING,
  cornersOf,
  describe,
  narrows,
  nearOf,
  nearText,
  readPeriod,
  spanOf,
  spanText,
  withFilter
} from './filters.ts'

group('a filter set or emptied', () => {
  test('is in the search, or out of it', () => {
    const one = withFilter({}, 'name', 'paul')
    expect(one).toEqual({ name: 'paul' })
    expect(withFilter(one, 'name', '')).toEqual({})
    expect(one).toEqual({ name: 'paul' })
  })

  test('the state or the head offices alone are not a search yet', () => {
    expect(narrows({ state: 'closed', head_offices: '1' })).toBe(false)
    expect(narrows({ state: 'closed', name: 'paul' })).toBe(true)
  })

  test('an office is a search for people, not for companies', () => {
    expect(narrows({ office: 'mayor' })).toBe(false)
    expect(narrows({ office: 'mayor', people: 'work' })).toBe(true)
    expect(narrows({ people: 'work' })).toBe(false)
  })

  test.each([
    ['NOT_NARROWING', NOT_NARROWING],
    ['ABOUT_MANAGER', ABOUT_MANAGER],
    ['ABOUT_ELECTED', ABOUT_ELECTED]
  ])("the backend's %s are the same", (group, names) => {
    const python = readFileSync('../web-backend/src/fork/directory/filters.py', 'utf8')
    expect(new RegExp(`${group} = \\(([^)]*)\\)`).exec(python)![1].match(/\w+/g)).toEqual(names)
  })
})

group('a year or a month typed', () => {
  test.each([
    ['1959', '1959'],
    [' 1959-3 ', '1959-03'],
    ['03/1959', '1959-03'],
    ['', ''],
    ['59', null],
    ['13/1959', null],
    ['1959-00', null]
  ])('%j is %j', (typed, period) => expect(readPeriod(typed)).toBe(period))

  test('from one to another, either left open', () => {
    expect(spanOf(spanText('1950', ''))).toEqual(['1950', ''])
    expect(spanText('', '')).toBe('')
    expect(spanOf(undefined)).toEqual(['', ''])
  })
})

test('a point and its distance, an area: as text and back', () => {
  const near = { lon: 7.75, lat: 48.58, km: 2.5 }
  expect(nearOf(nearText(near))).toEqual(near)
  expect(cornersOf('7~48~8~48~8~49')).toEqual([
    [7, 48],
    [8, 48],
    [8, 49]
  ])
})

test('what a search is about, its codes by their names', () => {
  const names = new Map([
    ['activity:56.10A', 'Restauration traditionnelle'],
    ['area:departement:67', 'Bas-Rhin'],
    ['office:mayor', 'Mayor'],
    ['run_by:7', 'Jean MARTIN']
  ])
  const filters = { name: 'paul', activity: '56.10A', area: 'departement:67', state: 'all' }
  expect(describe(filters, names)).toBe('“paul”, Restauration traditionnelle, Bas-Rhin')
  expect(describe({ people: 'work', person: 'jean', office: 'mayor', born: '1950..' }, names)).toBe(
    '“jean”, Mayor, born 1950–'
  )
  // An office says nothing of the companies.
  expect(describe({ office: 'mayor', run_by: '7', runs: '3' }, names)).toBe(
    'at least 3 companies, run by Jean MARTIN'
  )
})
