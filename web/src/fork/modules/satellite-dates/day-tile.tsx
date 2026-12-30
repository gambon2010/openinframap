// Fork: a day of the satellite dates, to choose or to look at: its small picture, the date
// under it.
import type { ButtonHTMLAttributes } from 'react'
import clsx from 'clsx'
import { lookPicture } from './backend.ts'
import { dayWords } from './days.ts'
import type { Area } from './squares.ts'

interface DayTileProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  area: Area
  day: string
  isOn: boolean
  /** Whether its picture is still to come. */
  isWaiting?: boolean
  /** Under the date. */
  note?: string
}

export function DayTile({ area, day, isOn, isWaiting, note, ...button }: DayTileProps) {
  return (
    <button type="button" className={clsx('oim-sd-day', isOn && 'oim-on')} aria-pressed={isOn} {...button}>
      <span className="oim-sd-picture">
        {isWaiting ? <span className="oim-spinner" /> : <img src={lookPicture(area, day)} alt="" />}
      </span>
      <span>{dayWords(day)}</span>
      {note && <small>{note}</small>}
    </button>
  )
}
