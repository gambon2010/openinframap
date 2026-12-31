import { describe, expect, it } from 'vitest'
import type { Look } from './backend.ts'
import { nearestDay, oneAMonth, periods, spanOf } from './days.ts'

const TODAY = new Date('2026-12-30T10:00:00Z')
const look = (clearness: Look['clearness'], masked = 0): Look => ({
  clearness,
  masked,
  white: 0,
  covered: 100
})

describe('the periods to look in', () => {
  it('offers what is new only when something is saved', () => {
    expect(periods(TODAY).map(([period]) => period)).toEqual(
      expect.arrayContaining(['recent', '2026', '2017'])
    )
    expect(periods(TODAY)[0][0]).toBe('recent')
    expect(periods(TODAY, '2026-12-11')[0][0]).toBe('since')
  })

  it('go from day to day', () => {
    expect(spanOf('recent', TODAY)).toEqual(['2026-09-30', '2026-12-30'])
    expect(spanOf('since', TODAY, '2026-11-30')).toEqual(['2026-12-01', '2026-12-30'])
    expect(spanOf('since', TODAY, '2026-12-30')).toEqual(['2026-12-30', '2026-12-30'])
    expect(spanOf('2019', TODAY)).toEqual(['2019-01-01', '2019-12-31'])
  })
})

describe('choosing days', () => {
  it('takes the clearest clear day of each month', () => {
    const looks = new Map([
      ['2026-12-11', look('clear', 4)],
      ['2026-12-05', look('clear', 1)],
      ['2026-11-14', look('partly')],
      ['2026-10-12', look('clear')]
    ])
    expect(oneAMonth(looks)).toEqual(['2026-10-12', '2026-12-05'])
  })

  it('finds the day nearest to a moment', () => {
    const days = ['2026-10-12', '2026-11-14', '2026-12-11']
    expect(nearestDay(days, Date.parse('2026-11-20'))).toBe('2026-11-14')
    expect(nearestDay(days, 0)).toBe('2026-10-12')
  })
})
