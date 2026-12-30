// Fork: choosing which dates of a place to download: a period, then the days Sentinel-2
// passed as small pictures (a figure for the clouds alone can't be trusted), the cloudy
// ones folded away.
import { useState } from 'react'
import { t, tn } from '../../core/i18n.ts'
import { FormRow, Select } from '../../ui/form.tsx'
import type { Look, Pass } from './backend.ts'
import { DayTile } from './day-tile.tsx'
import { megabytesOf, periods, spanOf } from './days.ts'
import type { PassSearch } from './pass-search.ts'
import type { Area } from './squares.ts'

interface PassPickerProps {
  search: PassSearch
  area: Area
  /** The days already here. */
  saved: string[]
  onDownload: () => void
}

export function PassPicker({ search, area, saved, onDownload }: PassPickerProps) {
  const lastSaved = saved.at(-1)
  const [picked, setPicked] = useState<string>()
  const today = new Date()
  const period = picked ?? (lastSaved ? 'since' : 'recent')
  return (
    <>
      <h3>{t('satellite-dates.add', 'Add dates')}</h3>
      <FormRow label={t('satellite-dates.period', 'Period')}>
        <Select field="period" value={period} onChange={setPicked} options={periods(today, lastSaved)} />
      </FormRow>
      <button
        type="button"
        className="oim-button"
        disabled={search.searching}
        onClick={() => void search.search(...spanOf(period, today, lastSaved))}
      >
        {t('satellite-dates.look', 'Look for images')}
      </button>
      {search.searching && <span className="oim-spinner oim-sd-searching" />}
      {search.problem && <p className="oim-sd-problem">{search.problem}</p>}
      {search.passes && <Found search={search} area={area} saved={saved} />}
      {search.chosen.size > 0 && (
        <div className="oim-sd-chosen">
          <span>{chosenText(search.chosen.size, area)}</span>
          <button type="button" className="oim-button primary" onClick={onDownload}>
            {t('satellite-dates.download', 'Download')}
          </button>
        </div>
      )}
    </>
  )
}

function chosenText(count: number, area: Area): string {
  return tn(
    'satellite-dates.chosen',
    '{{count}} date, about {{size}} MB',
    '{{count}} dates, about {{size}} MB',
    count,
    { size: megabytesOf(area.across, count) }
  )
}

function Found({ search, area, saved }: Omit<PassPickerProps, 'onDownload'>) {
  const { shown, cloudyCount, withCloudy, looking } = search
  if (!search.passes?.length)
    return <p className="oim-sd-note">{t('satellite-dates.no-passes', 'No image in this period.')}</p>
  return (
    <>
      <div>
        <button
          type="button"
          className="oim-button"
          disabled={looking}
          onClick={() => search.choose(search.clearDays, saved)}
        >
          {t('satellite-dates.all-clear', 'All the clear ones')}
        </button>
        <button
          type="button"
          className="oim-button"
          disabled={looking}
          onClick={() => search.choose(search.monthlyDays, saved)}
        >
          {t('satellite-dates.monthly', 'One a month')}
        </button>
      </div>
      <div className="oim-sd-days">
        {shown.map((pass) => (
          <PassTile key={pass.day} pass={pass} search={search} area={area} saved={saved} />
        ))}
      </div>
      {!withCloudy && cloudyCount > 0 && (
        <button type="button" className="oim-details-link" onClick={() => search.showCloudy()}>
          {tn(
            'satellite-dates.cloudy-too',
            'Show the {{count}} cloudy date too',
            'Show the {{count}} cloudy dates too',
            cloudyCount
          )}
        </button>
      )}
    </>
  )
}

interface PassTileProps extends Omit<PassPickerProps, 'onDownload'> {
  pass: Pass
}

function PassTile({ pass: { day }, search, area, saved }: PassTileProps) {
  const look = search.looks.get(day)
  const isSaved = saved.includes(day)
  return (
    <DayTile
      area={area}
      day={day}
      isOn={search.chosen.has(day)}
      isWaiting={!look}
      disabled={isSaved}
      note={isSaved ? t('satellite-dates.here', 'Saved') : look && clearnessText(look)}
      onClick={() => search.toggle(day)}
    />
  )
}

/** This much white, in per cent, is no longer "some" clouds; the mask may not say so, snow
 * is white too. */
const MOSTLY_WHITE = 50

function clearnessText({ clearness, white }: Look): string {
  if (clearness === 'clear') return t('satellite-dates.clear', 'Clear')
  if (clearness === 'cloudy') return t('satellite-dates.cloudy', 'Cloudy')
  return white >= MOSTLY_WHITE
    ? t('satellite-dates.white', 'Clouds or snow')
    : t('satellite-dates.partly', 'Some clouds')
}
