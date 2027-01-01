// Fork: a place's opening hours in its card: open or closed and what comes next; clicked,
// the week. Hours that can't be read are shown as written.
import { type ReactNode, useEffect, useState } from 'react'
import clsx from 'clsx'
import { t } from '../core/i18n.ts'
import { type HoursNow, type OpeningHours as Hours, readHours } from '../core/opening-hours.ts'
import type { Said } from '../services/place-facts.ts'
import { dayWords, nextWords, stateWord, weekday } from './hours-words.ts'
import './opening-hours.css'

/** A card left open says what's true now. */
const REFRESH_MS = 60_000

interface OpeningHoursProps {
  /** The hours, and who says them: several when the sources differ. */
  said: Said[]
  /** The French département the place is in ("67"): its public holidays. */
  department?: string | null
  /** When they were last checked ("2025-03-04"). */
  checked?: string
}

export function OpeningHours({ said, department, checked }: OpeningHoursProps) {
  const read = useRead(said, department)
  const moment = useNow()
  const [unfolded, setUnfolded] = useState(false)
  if (!read) return <AsWritten said={said} />
  const hours = read.map((each) => each?.at(moment) ?? null)
  const [first] = hours
  // Nothing to say but what's written: not read, or only a word ("on appointment").
  if (!first || hours.some((each) => each === null || onlyAComment(each))) return <AsWritten said={said} />
  const agreed = (hours as HoursNow[]).every(({ state }) => state === first.state)
  return (
    <>
      <button
        type="button"
        className="oim-hours-head"
        aria-expanded={unfolded}
        onClick={() => setUnfolded(!unfolded)}
      >
        {agreed ? <StateLine hours={first} alone={said.length === 1} /> : <SourcesDiffer />}{' '}
        {unfolded ? '▴' : '▾'}
      </button>
      {first.mayDiffer && (
        <div className="oim-hours-note">{t('hours.holiday', 'Public holiday: hours may differ today')}</div>
      )}
      {unfolded &&
        said.map(({ value, sources }, at) => (
          <Week
            key={value}
            hours={hours[at] as HoursNow}
            source={said.length > 1 ? sources.join(', ') : undefined}
          />
        ))}
      {unfolded && <div className="oim-hours-note">{checkedWords(checked)}</div>}
    </>
  )
}

/** Each of the hours read (null: can't be); null until they are. */
function useRead(said: Said[], department?: string | null): (Hours | null)[] | null {
  const [read, setRead] = useState<(Hours | null)[] | null>(null)
  const asked = said.map(({ value }) => value).join('\n')
  useEffect(() => {
    let wanted = true
    Promise.all(asked.split('\n').map((value) => readHours(value, department))).then(
      (found) => wanted && setRead(found),
      // The reader didn't load: the hours stay as written.
      () => undefined
    )
    return () => {
      wanted = false
    }
  }, [asked, department])
  return read
}

function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), REFRESH_MS)
    return () => clearInterval(timer)
  }, [])
  return now
}

function onlyAComment({ state, comment, days }: HoursNow): boolean {
  return state === 'unknown' && !!comment && days.every(({ spans }) => spans.every((span) => !span.sure))
}

/** "Open, closes at 19:00"; `alone`: one source, so what comes next is sure. */
function StateLine({ hours, alone }: { hours: HoursNow; alone: boolean }) {
  const word = stateWord(hours)
  if (!word) return hours.comment ?? t('hours.perhaps', 'May be open')
  const next = alone ? nextWords(hours) : undefined
  return (
    <>
      <span className={hours.state === 'open' ? 'oim-hours-open' : 'oim-hours-closed'}>{word}</span>
      {next && `, ${next}`}
    </>
  )
}

function SourcesDiffer() {
  return t('hours.sources-differ', 'The sources differ')
}

function Week({ hours, source }: { hours: HoursNow; source?: string }) {
  return (
    <>
      {source && <div>{source}</div>}
      <table className="oim-hours-week">
        <tbody>
          {hours.days.map(({ day, spans }, at) => (
            <tr key={at} className={clsx(at === 0 && 'oim-hours-today')}>
              <th>{weekday(day)}</th>
              <td>{dayWords(spans)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

/** A value a line, with its sources when they differ. */
function AsWritten({ said }: { said: Said[] }): ReactNode {
  return said.map(({ value, sources }) => (
    <div key={value}>{said.length > 1 ? `${value} (${sources.join(', ')})` : value}</div>
  ))
}

function checkedWords(checked: string | undefined): string {
  if (!checked) return t('hours.never-checked', 'No date of last check')
  const date = new Date(`${checked}T00:00`).toLocaleDateString(undefined, { dateStyle: 'long' })
  return t('hours.checked', 'Last checked on {{date}}', { date })
}
