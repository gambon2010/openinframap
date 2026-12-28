// Fork: My layers at a given moment: a bar at the bottom of the map with a slider over the
// items' own dates (model/period.ts). Only what's there then is drawn (store.view.moment);
// the layers can still be changed. The edits' history: timeline.ts.
import { clamp } from '../../../core/math.ts'
import { t } from '../../../core/i18n.ts'
import { useCommitted } from '../../../ui/react/committed.ts'
import { featureLabelParts } from '../model/labels.ts'
import type { UserFeature } from '../model/model.ts'
import { datesOf, hasDates, turningAt } from '../model/period.ts'
import { onArrowKeys } from './arrow-keys.ts'
import { ActionButton } from './buttons.tsx'
import { inputValue } from './editor/date-control.tsx'
import type { Workspace } from './workspace.tsx'

const MS_PER_MINUTE = 60_000
/** Each date is shown this long while playing. */
const MS_PER_STEP = 900
/** The slider goes a little before the first date and after the last. */
const MARGIN = 0.05
const MIN_MARGIN_MS = 60 * MS_PER_MINUTE
/** Names said of what begins or ends, the others counted. */
const NAMED = 3
const DATE_MARKS = 'oim-ul-date-marks'

export class MomentChoice {
  private timer: number | undefined

  constructor(private readonly ws: Workspace) {
    onArrowKeys(
      () => this.moment !== null,
      (by) => this.step(by)
    )
  }

  get moment(): number | null {
    return this.ws.store.view.moment
  }

  get playing(): boolean {
    return this.timer !== undefined
  }

  /** The items of the layers shown that have dates. */
  dated(): UserFeature[] {
    const { layers, hidden } = this.ws.store
    const shown = [...layers.values()].filter((layer) => !hidden.has(layer.id))
    return shown.flatMap((layer) => [...layer.features.values()]).filter((f) => hasDates(f.properties))
  }

  /** The bar opened: now, or the nearest date there is. */
  open() {
    this.ws.timeline.close()
    const dates = datesOf(this.dated())
    this.show(dates.length ? clamp(Date.now(), dates[0], dates[dates.length - 1]) : Date.now())
  }

  close() {
    this.stop()
    if (this.moment !== null) this.show(null)
  }

  /** Chosen by hand. */
  choose(moment: number) {
    this.stop()
    this.show(moment)
  }

  /** To the date before or the next. */
  step(by: -1 | 1) {
    const to = this.dateBeside(by)
    if (to !== undefined) this.choose(to)
  }

  togglePlaying() {
    if (this.playing) {
      this.stop()
      this.ws.update()
      return
    }
    // At the end: from the start again.
    const first = datesOf(this.dated())[0]
    if (first === undefined) return
    this.timer = window.setInterval(() => this.playStep(), MS_PER_STEP)
    this.show(this.dateBeside(1) ?? first)
  }

  private playStep() {
    const next = this.dateBeside(1)
    if (next === undefined) this.stop()
    this.show(next ?? this.moment)
  }

  private dateBeside(by: -1 | 1): number | undefined {
    const now = this.moment ?? 0
    const dates = datesOf(this.dated())
    return by > 0 ? dates.find((date) => date > now) : dates.filter((date) => date < now).at(-1)
  }

  private stop() {
    window.clearInterval(this.timer)
    this.timer = undefined
  }

  private show(moment: number | null) {
    this.ws.store.view.moment = moment
    this.ws.store.notify()
  }
}

export function MomentBar({ ws }: { ws: Workspace }) {
  const { choice, situations } = ws
  if (choice.moment === null) return null
  const dated = choice.dated()
  return (
    <div className="oim-ul-timeline">
      <Controls choice={choice} moment={choice.moment} dates={datesOf(dated)} />
      <div className="oim-ul-timeline-text">
        <span className="oim-ul-step">{momentText(dated, choice.moment)}</span>
        <ActionButton
          title={t(
            'userlayers.situation-title-now',
            'A situation: the layers shown, at this moment of their dates'
          )}
          onClick={() => void situations.nameNow()}
        >
          {t('userlayers.name-moment', 'Name this moment…')}
        </ActionButton>
      </div>
    </div>
  )
}

interface ControlsProps {
  choice: MomentChoice
  moment: number
  dates: number[]
}

function Controls({ choice, moment, dates }: ControlsProps) {
  const { playing } = choice
  return (
    <div className="oim-ul-timeline-controls">
      <ActionButton
        title={t('userlayers.date-before', 'The date before (←)')}
        onClick={() => choice.step(-1)}
      >
        ◀
      </ActionButton>
      <ActionButton
        primary
        title={playing ? t('userlayers.pause', 'Pause') : t('userlayers.play', 'Play')}
        disabled={!dates.length}
        onClick={() => choice.togglePlaying()}
      >
        {playing ? '⏸' : '▶'}
      </ActionButton>
      <ActionButton title={t('userlayers.date-next', 'The next date (→)')} onClick={() => choice.step(1)}>
        ▶|
      </ActionButton>
      <MomentSlider choice={choice} moment={moment} dates={dates} />
      <MomentInput choice={choice} moment={moment} />
      <ActionButton onClick={() => choice.choose(Date.now())}>{t('userlayers.now', 'Now')}</ActionButton>
      <ActionButton
        className="oim-ul-icon"
        title={t('userlayers.moment-exit', 'Show everything, whatever its dates')}
        onClick={() => choice.close()}
      >
        ×
      </ActionButton>
    </div>
  )
}

/** From a little before the first date to a little after the last, a mark at each. */
function MomentSlider({ choice, moment, dates }: ControlsProps) {
  const [first, last] = [dates[0] ?? moment, dates.at(-1) ?? moment]
  const margin = Math.max((last - first) * MARGIN, MIN_MARGIN_MS)
  return (
    <>
      <input
        type="range"
        className="oim-ul-slider"
        aria-label={t('userlayers.moment', 'Moment')}
        min={first - margin}
        max={last + margin}
        step="any"
        value={moment}
        list={DATE_MARKS}
        disabled={!dates.length}
        onChange={(event) => choice.choose(Number(event.target.value))}
      />
      <datalist id={DATE_MARKS}>
        {dates.map((date) => (
          <option key={date} value={date} />
        ))}
      </datalist>
    </>
  )
}

function MomentInput({ choice, moment }: Omit<ControlsProps, 'dates'>) {
  const shown = inputValue(new Date(moment))
  const choose = (text: string) => text && choice.choose(new Date(text).getTime())
  const input = useCommitted<HTMLInputElement>(shown, choose)
  return (
    <input
      type="datetime-local"
      aria-label={t('userlayers.moment', 'Moment')}
      defaultValue={shown}
      ref={input}
    />
  )
}

/** What begins and ends then, else how many of those with dates are there. */
function momentText(dated: UserFeature[], moment: number): string {
  if (!dated.length)
    return t('userlayers.no-dates', 'Nothing shown has dates yet: give an item some on its card.')
  const { begins, ends } = turningAt(dated, moment)
  const said = [
    begins.length && t('userlayers.begins', 'Begins: {{names}}', { names: namesOf(begins) }),
    ends.length && t('userlayers.ends', 'Ends: {{names}}', { names: namesOf(ends) })
  ].filter(Boolean)
  return (
    said.join(' · ') || t('userlayers.dated-count', 'Items with dates: {{count}}', { count: dated.length })
  )
}

function namesOf(features: UserFeature[]): string {
  const names = features.slice(0, NAMED).map((feature) => {
    const { name, what } = featureLabelParts(feature)
    return name || what
  })
  const others = features.length - names.length
  return names.join(', ') + (others ? ` +${others}` : '')
}
