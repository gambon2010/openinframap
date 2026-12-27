import { describe, expect, it } from 'vitest'
import type { Position } from 'geojson'
import { joined, linePieces, nearestPiece } from './join-lines.ts'

const lines = (...coordinates: Position[][]) => linePieces([{ type: 'MultiLineString', coordinates }])
const GAP = 0.1

describe('a line joined from its tiles’ pieces', () => {
  it('goes on from piece to piece, in any order, past the overlap of the tiles', () => {
    const [first, third, second] = lines(
      [
        [0, 0],
        [10, 0]
      ],
      [
        [19, 0.05],
        [30, 0]
      ],
      [
        [9, 0],
        [20, 0]
      ]
    )
    expect(joined([first], [first, third, second], GAP)).toEqual([first, second, third])
  })

  it('leaves out another line of the same height beside it', () => {
    const [clicked, beside] = lines(
      [
        [0, 0],
        [10, 0]
      ],
      [
        [0, 1],
        [10, 1]
      ]
    )
    expect(joined([clicked], [clicked, beside], GAP)).toEqual([clicked])
  })

  it('leaves out one that runs closer than the gap without either ending on it', () => {
    const [clicked, crossing] = lines(
      [
        [0, 0],
        [10, 0]
      ],
      [
        [5, 5],
        [5, 0.05],
        [6, 5]
      ]
    )
    expect(joined([clicked], [crossing], GAP)).toEqual([clicked])
  })
})

describe('the piece nearest a click', () => {
  const [near, far] = lines(
    [
      [0, 0],
      [10, 0]
    ],
    [
      [0, 3],
      [10, 3]
    ]
  )

  it('is measured to the line, not to its corners', () => {
    expect(nearestPiece([5, 1], [far, near], 2)).toBe(near)
  })

  it('is none when all are out of reach', () => {
    expect(nearestPiece([5, 50], [far, near], 2)).toBeUndefined()
  })
})
