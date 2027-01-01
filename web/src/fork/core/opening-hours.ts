// Fork: OpenStreetMap's opening hours ("Mo-Fr 08:00-12:00; PH off") read: open now or not,
// until when, and the days to come. By the opening_hours package, the reference reader of
// the format (1 MB, loaded the first time it's needed).
import type { nominatim_object, opening_hours } from 'opening_hours'
import { publicHolidaysOf, regionOf } from './french-regions.ts'
import { loadOnce } from './load-once.ts'

export type OpenState = 'open' | 'closed' | 'unknown'

/** When a place is open: from, to; not `sure` when only the start is given ("18:00+") or
 * the hours say it depends (`comment`). */
export interface OpenSpan {
  from: Date
  to: Date
  sure: boolean
  comment?: string
}

export interface DayHours {
  day: Date
  spans: OpenSpan[]
}

/** A place's hours at a moment. Every date is in the place's own time, whatever this
 * computer's is: read it with getHours() and the like. */
export interface HoursNow {
  now: Date
  state: OpenState
  /** What the hours say of this moment ("on appointment"). */
  comment?: string
  /** When the state changes next; null: not within a year. */
  changesAt: Date | null
  /** Today and the six days after. */
  days: DayHours[]
  /** Today is a public holiday the hours say nothing of. */
  mayDiffer: boolean
}

const DAYS_SHOWN = 7
// The next change is looked for no further: without a limit, a few values ("2019 Jul 01")
// have the reader search for ever.
const CHANGE_WITHIN_DAYS = 366
const FRANCE_TIME = 'Europe/Paris'
// What the reader says of "18:00+".
const OPEN_ENDED = 'Specified as open end. Closing time was guessed.'
const PUBLIC_HOLIDAYS = /\bPH\b/
const SCHOOL_HOLIDAYS = /\bSH\b/

const loadReader = loadOnce(async () => (await import('opening_hours')).default)

/** Hours read once for each value and département. */
const read = new Map<string, Promise<OpeningHours | null>>()

/** `department`: the French one the place is in ("67"), when it's in one. Null: hours the
 * reader can't make out (free text, mistakes). */
export function readHours(value: string, department?: string | null): Promise<OpeningHours | null> {
  const key = `${department ?? ''}|${value}`
  const known = read.get(key)
  if (known) return known
  const reading = loadReader().then((Reader) => parsed(Reader, value, department ?? undefined))
  read.set(key, reading)
  // The reader didn't load (out of reach for a moment): asked again the next time.
  reading.catch(() => read.delete(key))
  return reading
}

type Reader = typeof opening_hours

function parsed(Reader: Reader, value: string, department?: string): OpeningHours | null {
  // School holidays are known by region only.
  const calendar =
    department && (SCHOOL_HOLIDAYS.test(value) ? regionOf(department) : publicHolidaysOf(department))
  // Told no country, the reader takes Germany's holidays.
  if (!calendar && (PUBLIC_HOLIDAYS.test(value) || SCHOOL_HOLIDAYS.test(value))) return null
  try {
    const hours = new Reader(value, inFrance(calendar), { ...READING, tag_key: 'opening_hours' })
    const today = new Reader('PH', inFrance(department && publicHolidaysOf(department)))
    const known = new Reader('PH', inFrance(calendar))
    const isHoliday = (at: Date) => !!department && today.getState(at)
    const knowsHoliday = (at: Date) => PUBLIC_HOLIDAYS.test(value) && known.getState(at)
    const read = new OpeningHours(
      hours,
      department ? FRANCE_TIME : undefined,
      (at) => isHoliday(at) && !knowsHoliday(at)
    )
    // Some mistakes only show once the hours are asked for.
    read.at(new Date())
    return read
  } catch {
    // Not hours, or not ones it can read: shown as written.
    return null
  }
}

const READING = { mode: 0, map_value: undefined, warnings_severity: undefined, locale: 'en' } as const

/** What the reader wants to know of a place, for its holidays. */
function inFrance(state: string | undefined): nominatim_object | null {
  return state ? { address: { country_code: 'fr', state } } : null
}

export class OpeningHours {
  constructor(
    private readonly hours: opening_hours,
    /** The place's time zone; undefined: taken as this computer's. */
    private readonly timeZone: string | undefined,
    private readonly mayDiffer: (at: Date) => boolean
  ) {}

  /** Only whether it's open: for many places at once. */
  isOpen(moment: Date): boolean {
    return this.hours.getState(wallClock(moment, this.timeZone))
  }

  at(moment: Date): HoursNow {
    const now = wallClock(moment, this.timeZone)
    const comment = this.hours.getComment(now)
    const days = this.daysFrom(startOfDay(now))
    return {
      now,
      state: this.stateAt(now),
      comment: comment === OPEN_ENDED ? undefined : comment,
      changesAt: this.hours.getNextChange(now, addDays(now, CHANGE_WITHIN_DAYS)) ?? null,
      days,
      mayDiffer: this.mayDiffer(now) && !isAlwaysOpen(days)
    }
  }

  private stateAt(now: Date): OpenState {
    if (this.hours.getState(now)) return 'open'
    return this.hours.getUnknown(now) ? 'unknown' : 'closed'
  }

  private daysFrom(today: Date): DayHours[] {
    const spans = this.hours
      // From the day before: a span that began then isn't today's.
      .getOpenIntervals(addDays(today, -1), addDays(today, DAYS_SHOWN))
      .map(([from, to, unknown, comment]) => ({ from, to, sure: !unknown, comment: comment ?? undefined }))
      .map((span) => (span.comment === OPEN_ENDED ? { ...span, comment: undefined } : span))
      .flatMap(byDay)
    return Array.from({ length: DAYS_SHOWN }, (_, n) => {
      const day = addDays(today, n)
      return { day, spans: spans.filter((span) => startOfDay(span.from).getTime() === day.getTime()) }
    })
  }
}

/** A span of more than a day (open day and night) cut at each midnight; any other as it
 * is: a bar open until 02:00 is the evening's. */
function byDay(span: OpenSpan): OpenSpan[] {
  if (span.to <= addDays(span.from, 1)) return [span]
  const pieces: OpenSpan[] = []
  for (let from = span.from; from < span.to; from = addDays(startOfDay(from), 1)) {
    const midnight = addDays(startOfDay(from), 1)
    pieces.push({ ...span, from, to: midnight < span.to ? midnight : span.to })
  }
  return pieces
}

/** Open from midnight to midnight. */
export function isWholeDay({ from, to }: OpenSpan): boolean {
  const day = startOfDay(from)
  return from.getTime() === day.getTime() && to.getTime() === addDays(day, 1).getTime()
}

/** Open day and night, every day. */
export function isAlwaysOpen(days: DayHours[]): boolean {
  return days.every(({ spans }) => spans.length === 1 && isWholeDay(spans[0]))
}

export function startOfDay(at: Date): Date {
  return new Date(at.getFullYear(), at.getMonth(), at.getDate())
}

/** The same time of day `days` later. */
export function addDays(at: Date, days: number): Date {
  const later = new Date(at)
  later.setDate(later.getDate() + days)
  return later
}

/** What the clocks show somewhere, as a date of this computer's: the reader only knows
 * this computer's time. */
export function wallClock(moment: Date, timeZone: string | undefined): Date {
  if (!timeZone) return moment
  const parts = new Intl.DateTimeFormat('en', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric'
  }).formatToParts(moment)
  const part = (type: string) => Number(parts.find((each) => each.type === type)?.value)
  return new Date(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'))
}
