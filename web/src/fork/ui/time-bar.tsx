// Fork: a bar for time at the bottom of the map (docs/STYLE.md): My layers' past and its
// items' dates, the satellite images' dates. One at a time, whichever module's it is.
import type { ReactNode } from 'react'
import clsx from 'clsx'
import { t } from '../core/i18n.ts'
import './details.css'
import './time-bar.css'

interface Bar {
  close: () => void
}

let shown: Bar | undefined

/** A bar opens: the one there closes. */
export function onlyTimeBar(bar: Bar) {
  if (shown !== bar) shown?.close()
  shown = bar
}

export function TimeBar({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={clsx('oim-time-bar', className)}>{children}</div>
}

/** Its first line: the buttons and the slider. */
export function TimeBarControls({ children }: { children: ReactNode }) {
  return <div className="oim-time-bar-controls">{children}</div>
}

interface TimeBarTextProps {
  /** What the moment shown is. */
  says: string
  before?: ReactNode
  children?: ReactNode
}

/** The line under it. */
export function TimeBarText({ says, before, children }: TimeBarTextProps) {
  return (
    <div className="oim-time-bar-text">
      {before}
      <span className="oim-time-bar-step">{says}</span>
      {children}
    </div>
  )
}

/** What goes step by step. */
interface Steps {
  readonly playing: boolean
  step: (by: -1 | 1) => void
  togglePlaying: () => void
}

interface StepButtonsProps {
  steps: Steps
  canPlay?: boolean
  /** The tooltips. */
  before: string
  next: string
}

export function StepButtons({ steps, canPlay = true, before, next }: StepButtonsProps) {
  return (
    <>
      <button type="button" className="oim-button" title={before} onClick={() => steps.step(-1)}>
        ◀
      </button>
      <button
        type="button"
        className="oim-button primary"
        title={steps.playing ? t('time-bar.pause', 'Pause') : t('time-bar.play', 'Play')}
        disabled={!canPlay}
        onClick={() => steps.togglePlaying()}
      >
        {steps.playing ? '⏸' : '▶'}
      </button>
      <button type="button" className="oim-button" title={next} onClick={() => steps.step(1)}>
        ▶|
      </button>
    </>
  )
}
