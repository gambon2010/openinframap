import { beforeEach, describe, expect, it, vi } from 'vitest'
import { onlyTimeBar } from '../../ui/time-bar.tsx'
import type { Place } from './backend.ts'
import { Timeline } from './timeline.ts'

const DAYS = ['2026-10-12', '2026-11-14', '2026-12-11']
const place = (days = DAYS): Place => ({
  id: 1,
  name: 'Port',
  area: '2136-1413-1',
  days,
  missing: [],
  bytes: 0,
  may_delete: true,
  download: null
})

describe('going through a place’s days', () => {
  let timeline: Timeline
  beforeEach(() => {
    timeline = new Timeline()
    timeline.open(place())
  })

  it('opens on the latest, and stays within the days there are', () => {
    expect(timeline.day).toBe('2026-12-11')
    timeline.step(1)
    expect(timeline.day).toBe('2026-12-11')
    timeline.step(-1)
    expect(timeline.day).toBe('2026-11-14')
  })

  it('plays from the start once at the end, then stops at the last', () => {
    vi.useFakeTimers()
    timeline.togglePlaying()
    expect(timeline.day).toBe('2026-10-12')
    vi.advanceTimersByTime(10_000)
    expect(timeline.day).toBe('2026-12-11')
    expect(timeline.playing).toBe(false)
    vi.useRealTimers()
  })

  it('keeps its day when others come, leaves one deleted', () => {
    timeline.update([place([...DAYS, '2026-12-29'])])
    expect(timeline.day).toBe('2026-12-11')
    timeline.compareWith('2026-10-12')
    timeline.update([place(['2026-11-14'])])
    expect(timeline.day).toBe('2026-11-14')
    expect(timeline.comparison).toBeNull()
    timeline.update([place([])])
    expect(timeline.place).toBeNull()
  })

  it('closes when another bar opens', () => {
    onlyTimeBar({ close: () => undefined })
    expect(timeline.place).toBeNull()
  })

  it('keeps the line between two days inside the place', () => {
    timeline.compareWith('2026-10-12')
    timeline.moveLine(1.4)
    expect(timeline.comparison).toEqual({ day: '2026-10-12', line: 1 })
  })
})

it('opens a new place with its first day only', () => {
  const timeline = new Timeline()
  timeline.openOnceSaved(1)
  timeline.update([place([])])
  expect(timeline.place).toBeNull()
  timeline.update([place(['2026-12-11'])])
  expect(timeline.day).toBe('2026-12-11')
  timeline.close()
  timeline.update([place()])
  expect(timeline.place).toBeNull()
})
