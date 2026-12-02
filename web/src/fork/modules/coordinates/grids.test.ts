import { describe, expect, test } from 'vitest'
import { parseGrid } from './grids.ts'

// Points each projection defines exactly: Lambert-93's origin is 3°E 46.5°N; a UTM
// zone's central meridian (31: 3°E) is at easting 500000, the equator at northing 0
// (north) or 10000000 (south).
describe('parseGrid', () => {
  test("Lambert-93's origin, written several ways", () => {
    for (const query of [
      '700000 6600000',
      '700000, 6600000',
      'L93 700000 6600000',
      'Lambert 93: 700000;6600000'
    ]) {
      const found = parseGrid(query)
      expect(found?.grid).toBe('lambert93')
      expect(found?.longitude).toBeCloseTo(3, 6)
      expect(found?.latitude).toBeCloseTo(46.5, 6)
    }
  })

  test('UTM on the equator, from the north and from the south', () => {
    const north = parseGrid('31N 500000 0')
    expect(north?.grid).toBe('utm')
    expect(north?.longitude).toBeCloseTo(3, 6)
    expect(north?.latitude).toBeCloseTo(0, 6)
    const south = parseGrid('31M 500000E 10000000N')
    expect(south?.latitude).toBeCloseTo(0, 6)
  })

  test('a UTM point in Alsace lands in Alsace', () => {
    const found = parseGrid('32U 401234 5381234')
    expect(found?.longitude).toBeGreaterThan(7.6)
    expect(found?.longitude).toBeLessThan(7.7)
    expect(found?.latitude).toBeGreaterThan(48.5)
    expect(found?.latitude).toBeLessThan(48.6)
  })

  test('numbers outside the grids, and other queries, are not coordinates', () => {
    expect(parseGrid('700000 9600000')).toBeNull()
    expect(parseGrid('61N 500000 0')).toBeNull()
    expect(parseGrid('67000 strasbourg')).toBeNull()
    expect(parseGrid('32U LU 86828 71476')).toBeNull()
    expect(parseGrid('33015351100028')).toBeNull()
  })
})
