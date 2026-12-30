import { describe, expect, it } from 'vitest'
import { areaAround, areaName, areaNamed, edgesOf, kilometresAcross, squaresOf } from './squares.ts'

const STRASBOURG: [number, number] = [7.75, 48.58]

describe('an area of squares', () => {
  it('is the square of the point, named as the backend does', () => {
    const area = areaAround(STRASBOURG, 1)
    expect(areaName(area)).toBe('2136-1413-1')
    expect(areaNamed('2136-1413-1')).toEqual(area)
  })

  it.each([1, 2, 3, 4])('holds the point well inside, %i across', (across) => {
    const { west, south, east, north } = edgesOf(areaAround(STRASBOURG, across))
    const quarter = across > 1 ? (east - west) / 8 : 0
    expect(west + quarter).toBeLessThan(STRASBOURG[0])
    expect(east - quarter).toBeGreaterThan(STRASBOURG[0])
    expect(south).toBeLessThan(STRASBOURG[1])
    expect(north).toBeGreaterThan(STRASBOURG[1])
  })

  it('stays on the map at its edges', () => {
    expect(areaAround([180, -85.05], 4)).toEqual({ x: 4092, y: 4092, across: 4 })
  })

  it('lists its squares row by row', () => {
    expect(squaresOf({ x: 5, y: 7, across: 2 })).toEqual([
      { x: 5, y: 7 },
      { x: 6, y: 7 },
      { x: 5, y: 8 },
      { x: 6, y: 8 }
    ])
  })

  it('is 6.5 km wide in Strasbourg', () => {
    expect(kilometresAcross(1, STRASBOURG[1])).toBeCloseTo(6.47, 1)
  })
})
