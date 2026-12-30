import { describe, expect, test } from 'vitest'
import {
  catalogueCode,
  concreteSidc,
  entriesOf,
  entryOf,
  categoriesFor,
  rowCode,
  searchCatalogue,
  sharedName,
  symbolName,
  versionsOf
} from './catalogue.ts'
import { VARIANTS } from '../graphics/variants.ts'
import { CATEGORIES } from './catalogue.constants.ts'
import catalogue from './symbols-2525c.json'

describe('codes', () => {
  test('identity and status filled in, and taken out again', () => {
    expect(concreteSidc('S*G*UCI--------', 'H', 'A')).toBe('SHGAUCI--------')
    // Fixed identity or status in the catalogue stays.
    expect(concreteSidc('EFIPAA---------', 'H', 'A')).toBe('EFIPAA---------')
    expect(catalogueCode('SHGAUCI----F---')).toBe('S*G*UCI---')
  })

  test('a concrete code finds its catalogue entry, whatever its modifiers', () => {
    expect(symbolName('SHGAUCI----F---')).toBe('Infantry')
    expect(entryOf('GFGPOLAGM------')?.[3]).toBe('L')
    expect(symbolName('SFGPZZZZZZ-----')).toBeUndefined()
  })
})

describe('the catalogue', () => {
  test('codes are 15 characters and unique', () => {
    const codes = catalogue.groups.flatMap((g) => g.symbols.map((s) => s[0] as string))
    expect(codes.every((c) => c.length === 15)).toBe(true)
    expect(new Set(codes).size).toBe(codes.length)
  })

  test('has symbols and tactical graphics', () => {
    expect(searchCatalogue('', 'symbols').length).toBeGreaterThan(1400)
    // 216 in the source, less the 17 rectangular ones (need a width: removed).
    expect(searchCatalogue('', 'graphics').length).toBeGreaterThan(190)
  })
})

describe('search', () => {
  test('every word must match, any order, any case', () => {
    const names = searchCatalogue('ATTACK main', 'graphics').map((e) => e[1])
    expect(names).toContain('Main attack (axis of advance)')
    expect(names.every((n) => /main/i.test(n) && /attack/i.test(n))).toBe(true)
  })

  test('symbols and graphics are kept apart', () => {
    expect(searchCatalogue('phase line', 'symbols')).toEqual([])
    expect(searchCatalogue('phase line', 'graphics').map((e) => e[1])).toContain('Phase line')
  })

  test('within a group', () => {
    const tasks = searchCatalogue('', 'graphics', 'Tasks')
    expect(tasks.length).toBeGreaterThan(10)
    expect(tasks.every((e) => e[0].startsWith('G*T*'))).toBe(true)
  })

  test('categories per mode, in plain words', () => {
    expect(categoriesFor('graphics')).toEqual(
      expect.arrayContaining(['Arrows', 'Tasks', 'Lines', 'Areas', 'Obstacles'])
    )
    expect(categoriesFor('symbols')).toEqual(expect.arrayContaining(['Units', 'Incidents and emergencies']))
    expect(searchCatalogue('', 'graphics', 'Arrows').map((e) => e[1])).toContain(
      'Main attack (axis of advance)'
    )
    expect(searchCatalogue('', 'graphics', 'Lines').map((e) => e[1])).toContain('Phase line')
    expect(searchCatalogue('', 'graphics', 'Lines').map((e) => e[1])).not.toContain(
      'Main attack (axis of advance)'
    )
  })

  test('every symbol and graphic is in at least one category', () => {
    for (const mode of ['symbols', 'graphics'] as const) {
      const inSome = new Set(
        CATEGORIES.filter((c) => c.mode === mode).flatMap((c) =>
          searchCatalogue('', mode, c.label).map((e) => e[0])
        )
      )
      const missing = searchCatalogue('', mode).filter((e) => !inSome.has(e[0]))
      expect(missing.map((e) => e[1])).toEqual([])
    }
  })
})

describe('graphics with two versions: one row each', () => {
  const AXIS = 'G*G*OLAGM------'
  const DIRECTION = 'G*G*OLKGM------'
  const names = (query: string, category?: string, recent?: string[]) =>
    searchCatalogue(query, 'graphics', category, recent).map((entry) => entry[1])
  const mainAttacks = (query: string, recent?: string[]) =>
    names(query, undefined, recent).filter((name) => name.startsWith('Main attack'))

  test("a category's row is its own version", () => {
    expect(names('block', 'Obstacles').filter((name) => name.startsWith('Block'))).toEqual([
      'Block (obstacle)'
    ])
    expect(names('block', 'Tasks')).toEqual(['Block (task)'])
  })

  test('the version searched for; when both match, the one used last, else the first', () => {
    expect(mainAttacks('direction of attack')).toEqual(['Main attack (direction of attack)'])
    expect(mainAttacks('main attack')).toEqual(['Main attack (axis of advance)'])
    expect(mainAttacks('main attack', [DIRECTION, AXIS])).toEqual(['Main attack (direction of attack)'])
  })

  test('one favourite, shown as the version used last', () => {
    const favourite = entriesOf([AXIS], 'graphics', [DIRECTION])
    expect(favourite.map(([code]) => code)).toEqual([DIRECTION])
    expect(rowCode(favourite[0])).toBe(AXIS)
  })

  test('both versions of a pair are called the same', () => {
    const paired = searchCatalogue('', 'graphics').flatMap((entry) => {
      const versions = versionsOf(entry)
      return versions ? [versions.map(sharedName)] : []
    })
    expect(paired.length).toBe(VARIANTS.length)
    expect(paired.every(([first, second]) => first === second)).toBe(true)
  })

  test('no two graphics have the same name', () => {
    const all = searchCatalogue('', 'graphics').flatMap((entry) => versionsOf(entry) ?? [entry])
    expect(new Set(all.map((entry) => entry[1].toLowerCase())).size).toBe(all.length)
  })
})
