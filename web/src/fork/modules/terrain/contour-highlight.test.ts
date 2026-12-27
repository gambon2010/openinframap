import { describe, expect, it } from 'vitest'
import type { Position } from 'geojson'
import { linePieces } from '../../core/join-lines.ts'
import { type FollowedLine, followed, placeNear } from './contour-highlight.ts'

const lines = (...coordinates: Position[][]) => linePieces([{ type: 'MultiLineString', coordinates }])

// One line in three tiles' pieces, and another of the same height just north of it.
const [west, middle, east, other] = lines(
  [
    [7.0, 48],
    [7.02, 48]
  ],
  [
    [7.02, 48],
    [7.04, 48]
  ],
  [
    [7.04, 48],
    [7.06, 48]
  ],
  [
    [7.0, 48.01],
    [7.06, 48.01]
  ]
)
const clicked: FollowedLine = { height: 290, place: [7.01, 48], tileZoom: 14, lit: [west] }

describe('a contour line followed as the map moves', () => {
  it('goes on into the tiles loaded, and never onto its neighbour', () => {
    const line = followed(clicked, [west, middle, other], 14)
    expect(line.lit).toEqual([west, middle])
    // Moved east: the first tile is gone, the line is still the same one.
    expect(followed(line, [middle, east, other], 14).lit).toEqual([west, middle, east])
  })

  it('is found again in another zoom’s tiles, drawn a little off', () => {
    const [closer] = lines([
      [7.0, 48.0002],
      [7.03, 48.0002]
    ])
    expect(followed(clicked, [closer, other], 15).lit).toEqual([closer])
  })

  it('goes dark where its height isn’t drawn, and comes back', () => {
    const dark = followed(clicked, [], 12)
    expect(dark.lit).toEqual([])
    expect(followed(dark, [west, other], 14).lit).toEqual([west])
  })

  it('is looked for next where it’s nearest the middle of the map', () => {
    expect(placeNear([7.03, 48.005], { ...clicked, lit: [west, middle] })).toEqual([7.03, 48])
    expect(placeNear([7.03, 48.005], { ...clicked, lit: [] })).toEqual([7.01, 48])
  })
})
