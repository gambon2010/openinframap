import { expect, test } from 'vitest'
import { pieceAt, pieceBeside, piecesOf, placesOf, positionAt } from './history.ts'
import type { SavedChange } from './model.ts'

/** Changes saved by someone at a minute: ['Ann', 0], ... */
const saved = (...made: [author: string, minute: number][]) =>
  made.map(([author, minute], at) => ({
    id: at + 1,
    author,
    saved_at: new Date(Date.UTC(2026, 11, 28, 10, 0, minute * 60)).toISOString()
  })) as SavedChange[]

const MINUTE = 60_000

test('a piece of work: one person, less than two minutes between changes', () => {
  const changes = saved(['Ann', 0], ['Ann', 1.5], ['Ann', 3], ['Bob', 3.1], ['Ann', 3.2], ['Ann', 5.2])
  expect(piecesOf(changes)).toEqual([
    { from: 0, to: 3 },
    { from: 3, to: 4 },
    { from: 4, to: 5 },
    { from: 5, to: 6 }
  ])
  expect(piecesOf([])).toEqual([])
})

test('the slider goes by time, a night no longer than half an hour', () => {
  const places = placesOf(saved(['Ann', 0], ['Ann', 10], ['Ann', 600], ['Ann', 601]))
  expect(places.map((place) => place / MINUTE)).toEqual([0, 2, 12, 42, 43])
  expect(placesOf([])).toEqual([0])
})

test('a save ended before one begun earlier does not go back in time', () => {
  expect(placesOf(saved(['Ann', 5], ['Bob', 4], ['Bob', 6])).map((place) => place / MINUTE)).toEqual([
    0, 2, 2, 3
  ])
})

test('a place gives the last change by then, all of those saved at once', () => {
  const places = [0, 2, 2, 2, 5]
  expect([0, 1, 2, 4.9, 5, 99].map((place) => positionAt(places, place))).toEqual([0, 0, 3, 3, 4, 4])
  expect(positionAt([0], 7)).toBe(0)
})

test('from piece to piece, from inside one too', () => {
  const pieces = [
    { from: 0, to: 3 },
    { from: 3, to: 4 },
    { from: 4, to: 9 }
  ]
  expect([0, 2, 3, 4, 9].map((position) => pieceBeside(pieces, position, 1))).toEqual([3, 3, 4, 9, 9])
  expect([0, 2, 3, 4, 6].map((position) => pieceBeside(pieces, position, -1))).toEqual([0, 0, 0, 3, 4])
  expect(pieceAt(pieces, 0)).toBeUndefined()
  expect(pieceAt(pieces, 5)).toEqual({ from: 4, to: 9 })
})
