// Fork: a place's opening hours in words: "closes at 19:00", "opens tomorrow at 08:30", a
// day's line. Pure.
import { t } from '../core/i18n.ts'
import {
  type HoursNow,
  type OpenSpan,
  addDays,
  isAlwaysOpen,
  isWholeDay,
  startOfDay
} from '../core/opening-hours.ts'

const CLOSING_SOON_MINUTES = 30
const DAYS_BY_NAME = 7

export function timeOf(at: Date): string {
  return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
}

/** "Open", "Closing soon", "Closed"; undefined when it can't be told. */
export function stateWord({ state, changesAt, now }: HoursNow): string | undefined {
  if (state === 'unknown') return undefined
  if (state === 'closed') return t('hours.closed', 'Closed')
  const minutesLeft = changesAt ? (changesAt.getTime() - now.getTime()) / 60_000 : Infinity
  return minutesLeft <= CLOSING_SOON_MINUTES
    ? t('hours.closing-soon', 'Closing soon')
    : t('hours.open', 'Open')
}

/** What comes next: "closes at 19:00", "opens tomorrow at 08:30"; undefined: nothing in
 * sight. */
export function nextWords({ state, changesAt, now, days }: HoursNow): string | undefined {
  if (state === 'open' && isAlwaysOpen(days)) return t('hours.day-and-night', 'day and night')
  if (!changesAt) return undefined
  const time = timeOf(changesAt)
  const daysAway = Math.round((startOfDay(changesAt).getTime() - startOfDay(now).getTime()) / 86_400_000)
  if (state === 'open')
    // Past midnight is still tonight.
    return daysAway <= 1
      ? t('hours.closes-at', 'closes at {{time}}', { time })
      : t('hours.closes-on', 'closes {{day}} at {{time}}', { day: dayName(changesAt, now), time })
  if (state === 'unknown') return undefined
  if (daysAway === 0) return t('hours.opens-at', 'opens at {{time}}', { time })
  if (daysAway === 1) return t('hours.opens-tomorrow', 'opens tomorrow at {{time}}', { time })
  return t('hours.opens-on', 'opens {{day}} at {{time}}', { day: dayName(changesAt, now), time })
}

/** "Monday" within a week, else "1 April". */
function dayName(day: Date, now: Date): string {
  const near = day < addDays(startOfDay(now), DAYS_BY_NAME)
  return day.toLocaleDateString(undefined, near ? { weekday: 'long' } : { day: 'numeric', month: 'long' })
}

export function weekday(day: Date): string {
  return day.toLocaleDateString(undefined, { weekday: 'long' })
}

/** A day's hours: "08:00–12:00, 14:00–18:00". */
export function dayWords(spans: OpenSpan[]): string {
  if (!spans.length) return t('hours.closed', 'Closed')
  return spans.map(spanWords).join(', ')
}

function spanWords(span: OpenSpan): string {
  const times = spanTimes(span)
  return span.comment ? `${times} (${span.comment})` : times
}

function spanTimes(span: OpenSpan): string {
  if (isWholeDay(span)) return t('hours.all-day', 'Day and night')
  // Only its start is known.
  if (!span.sure && !span.comment) return t('hours.from', 'from {{time}}', { time: timeOf(span.from) })
  return `${timeOf(span.from)}–${timeOf(span.to)}`
}
