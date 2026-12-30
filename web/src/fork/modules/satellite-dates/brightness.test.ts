import { expect, it } from 'vitest'
import { brightening } from './brightness.ts'

const pixels = (...each: number[][]) => new Uint8ClampedArray(each.flat())
const grey = (level: number, opacity = 255) => [level, level, level, opacity]

it('brightens a dark day, within reason', () => {
  expect(brightening(pixels(grey(50)))).toBeCloseTo(1.7)
  expect(brightening(pixels(grey(5)))).toBe(2.2)
})

it('never darkens a bright one', () => {
  expect(brightening(pixels(grey(140)))).toBe(1)
})

it('counts neither clouds nor what the pass didn’t cover', () => {
  expect(brightening(pixels(grey(50), grey(250), grey(0, 0)))).toBeCloseTo(1.7)
  expect(brightening(pixels(grey(250)))).toBe(1)
})
