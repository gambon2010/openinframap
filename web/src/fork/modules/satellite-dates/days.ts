// Fork: days as the satellite images have them ("2026-12-11"): in words, the periods to
// look in, the best day of each month. Pure.
import { t } from '../../core/i18n.ts'
import type { Look } from './backend.ts'

/** The first whole year of Sentinel-2's two satellites over France. */
const FIRST_YEAR = 2017
const RECENT_MONTHS = 3

export const dayOf = (date: Date): string => date.toISOString().slice(0, 10)
export const timeOf = (day: string): number => Date.parse(day)

/** "11 Dec 2026", as the browser's language writes it. */
export function dayWords(day: string): string {
  const format = { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' } as const
  return new Date(day).toLocaleDateString(undefined, format)
}

/** What's looked in: "recent", "since" (the last one saved) or a year. */
export type Period = string

export function periods(today: Date, lastSaved?: string): [Period, string][] {
  const year = today.getUTCFullYear()
  const years = Array.from({ length: year - FIRST_YEAR + 1 }, (_, back) => String(year - back))
  return [
    ...(lastSaved
      ? [['since', t('satellite-dates.since', 'Since the last one saved')] as [Period, string]]
      : []),
    ['recent', t('satellite-dates.recent', 'The last {{count}} months', { count: RECENT_MONTHS })],
    ...years.map((each): [Period, string] => [each, each])
  ]
}

/** A period's first and last day. */
export function spanOf(period: Period, today: Date, lastSaved?: string): [string, string] {
  const last = dayOf(today)
  // Saved today already: today again, not a period that ends before it starts.
  if (period === 'since' && lastSaved) return [lastSaved < last ? dayAfter(lastSaved) : last, last]
  if (period === 'recent') {
    const first = new Date(today)
    first.setUTCMonth(first.getUTCMonth() - RECENT_MONTHS)
    return [dayOf(first), last]
  }
  return [`${period}-01-01`, `${period}-12-31`]
}

function dayAfter(day: string): string {
  const date = new Date(day)
  date.setUTCDate(date.getUTCDate() + 1)
  return dayOf(date)
}

/** The clearest of the clear days of each month. */
export function oneAMonth(looks: ReadonlyMap<string, Look>): string[] {
  const best = new Map<string, string>()
  const clouds = (day: string) => looks.get(day)!.masked + looks.get(day)!.white
  for (const [day, { clearness }] of looks) {
    const month = day.slice(0, 7)
    const kept = best.get(month)
    if (clearness === 'clear' && (!kept || clouds(day) < clouds(kept))) best.set(month, day)
  }
  return [...best.values()].sort()
}

/** The day of a list nearest to a moment. */
export function nearestDay(days: string[], time: number): string {
  const distance = (day: string) => Math.abs(timeOf(day) - time)
  return days.reduce((best, day) => (distance(day) < distance(best) ? day : best))
}

/** About how much is downloaded for an area's days: measured, 7 MB a day for one square,
 * 53 for sixteen. */
export function megabytesOf(across: number, days: number): number {
  return Math.round((4 + 3 * across ** 2) * days)
}
