// Fork: the bar of the satellite dates at the bottom of the map: which saved day of a
// place shows, and the day it's compared with.
import { t } from '../../core/i18n.ts'
import { Select } from '../../ui/form.tsx'
import { StepButtons, TimeBar, TimeBarControls, TimeBarText } from '../../ui/time-bar.tsx'
import { useChanges } from '../../ui/react/use-changes.ts'
import { dayWords, timeOf } from './days.ts'
import type { Timeline } from './timeline.ts'

const DAY_MARKS = 'oim-sd-day-marks'

export function DatesBar({ timeline }: { timeline: Timeline }) {
  useChanges(timeline)
  if (!timeline.place) return null
  return (
    <TimeBar>
      <Controls timeline={timeline} />
      <TimeBarText says={stepText(timeline)}>
        <CompareWith timeline={timeline} />
      </TimeBarText>
    </TimeBar>
  )
}

function Controls({ timeline }: { timeline: Timeline }) {
  const { days, day } = timeline
  return (
    <TimeBarControls>
      <StepButtons
        steps={timeline}
        canPlay={days.length > 1}
        before={t('satellite-dates.day-before', 'The date before (←)')}
        next={t('satellite-dates.day-next', 'The next date (→)')}
      />
      <input
        type="range"
        aria-label={t('satellite-dates.date', 'Date')}
        aria-valuetext={dayWords(day)}
        min={timeOf(days[0])}
        max={timeOf(days.at(-1)!)}
        step="any"
        value={timeOf(day)}
        list={DAY_MARKS}
        disabled={days.length < 2}
        onChange={(event) => timeline.goToTime(Number(event.target.value))}
      />
      <datalist id={DAY_MARKS}>
        {days.map((each) => (
          <option key={each} value={timeOf(each)} />
        ))}
      </datalist>
      <strong className="oim-sd-now">{dayWords(day)}</strong>
      <button
        type="button"
        className="oim-button"
        title={t('satellite-dates.close', 'Take the images off the map')}
        onClick={timeline.close}
      >
        ×
      </button>
    </TimeBarControls>
  )
}

function CompareWith({ timeline }: { timeline: Timeline }) {
  const { days, comparison } = timeline
  if (days.length < 2) return null
  return (
    <label className="oim-sd-compare">
      {t('satellite-dates.compare', 'Compare with')}
      <Select
        field="compare"
        value={comparison?.day ?? ''}
        options={[
          ['', t('satellite-dates.compare-none', 'nothing')],
          ...[...days].reverse().map((day): [string, string] => [day, dayWords(day)])
        ]}
        onChange={(day) => timeline.compareWith(day || null)}
      />
    </label>
  )
}

/** The place and which of its dates, or which day is on which side. */
function stepText({ place, days, day, comparison }: Timeline): string {
  if (comparison)
    return t('satellite-dates.sides', '{{name}}: {{left}} on the left, {{right}} on the right', {
      name: place!.name,
      left: dayWords(comparison.day),
      right: dayWords(day)
    })
  return t('satellite-dates.step', '{{name}}: date {{at}} of {{count}}', {
    name: place!.name,
    at: days.indexOf(day) + 1,
    count: days.length
  })
}
