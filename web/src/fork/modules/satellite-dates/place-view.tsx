// Fork: a place in the satellite dates' panel: its name, the images saved, and more to
// download (pass-picker.tsx).
import { useEffect, useState } from 'react'
import { t, tn } from '../../core/i18n.ts'
import { askToConfirm } from '../../ui/ask.tsx'
import { contextMenuHandlers } from '../../ui/context-menu.tsx'
import { FormRow, TextField } from '../../ui/form.tsx'
import { useChanges } from '../../ui/react/use-changes.ts'
import {
  type Download,
  type Place,
  type Trouble,
  addDays,
  addPlace,
  deleteDay,
  renamePlace,
  stopDownload
} from './backend.ts'
import { DayTile } from './day-tile.tsx'
import { dayWords } from './days.ts'
import { PassPicker } from './pass-picker.tsx'
import { PassSearch } from './pass-search.ts'
import type { SavedPlaces } from './places.ts'
import type { Area } from './squares.ts'
import type { Timeline } from './timeline.ts'

interface PlaceViewProps {
  area: Area
  places: SavedPlaces
  timeline: Timeline
}

export function PlaceView({ area, places, timeline }: PlaceViewProps) {
  const [search] = useState(() => new PassSearch(area))
  useChanges(search)
  useEffect(() => () => search.stop(), [search])
  const [typedName, setTypedName] = useState('')
  const place = places.open
  const name = place?.name ?? (typedName || search.suggestedName)

  const rename = (given: string) => {
    if (place && given) void places.change(() => renamePlace(place.id, given))
    else setTypedName(given)
  }
  const download = async () => {
    const days = [...search.chosen]
    const add = async () => {
      const { id } = await addPlace(name || t('satellite-dates.unnamed', 'Place'), area, days)
      timeline.openOnceSaved(id)
    }
    if (await places.change(() => (place ? addDays(place.id, days) : add()))) search.choose([], [])
  }
  return (
    <>
      <FormRow label={t('satellite-dates.name', 'Name')}>
        <TextField
          field="name"
          value={name}
          placeholder={t('satellite-dates.name-hint', 'What to call it')}
          onChange={rename}
        />
      </FormRow>
      {place && <SavedDays place={place} places={places} timeline={timeline} area={area} />}
      {places.isWritable && (
        <PassPicker search={search} area={area} saved={place?.days ?? []} onDownload={download} />
      )}
    </>
  )
}

interface SavedDaysProps extends PlaceViewProps {
  place: Place
}

function SavedDays({ place, places, timeline, area }: SavedDaysProps) {
  useChanges(timeline)
  const { days, missing, download } = place
  const show = (day: string) => {
    timeline.open(place)
    timeline.goTo(day)
  }
  const askToDelete = async (day: string) => {
    const sure = await askToConfirm(
      t('satellite-dates.delete-day-title', 'Delete the image of {{day}}?', { day: dayWords(day) }),
      t('satellite-dates.delete-day-what', 'For everyone. It could be downloaded again.'),
      t('satellite-dates.delete-day-confirm', 'Delete the image')
    )
    if (sure) await places.change(() => deleteDay(place.id, day))
  }
  const menuOf = (day: string) => [
    {
      label: t('satellite-dates.delete', 'Delete…'),
      danger: true,
      disabled: !place.may_delete || !places.isWritable,
      run: () => void askToDelete(day)
    }
  ]
  return (
    <>
      <h3>{tn('satellite-dates.saved', '{{count}} date saved', '{{count}} dates saved', days.length)}</h3>
      {days.length > 0 && (
        <div className="oim-sd-days oim-sd-saved">
          {[...days].reverse().map((day) => (
            <DayTile
              key={day}
              area={area}
              day={day}
              isOn={timeline.place?.id === place.id && timeline.day === day}
              onClick={() => show(day)}
              {...contextMenuHandlers(() => menuOf(day))}
            />
          ))}
        </div>
      )}
      {download?.running ? (
        <Downloading download={download} onStop={() => places.change(() => stopDownload(place.id))} />
      ) : (
        <LeftToDownload
          count={missing.length}
          trouble={download?.trouble ?? null}
          onGoOn={places.isWritable ? () => places.change(() => addDays(place.id, missing)) : undefined}
        />
      )}
    </>
  )
}

function Downloading({ download, onStop }: { download: Download; onStop: () => void }) {
  return (
    <p className="oim-sd-note" aria-live="polite">
      <span className="oim-spinner" />
      {t('satellite-dates.downloading', 'Downloading: {{done}} of {{total}}', { ...download })}{' '}
      <button type="button" className="oim-details-link" onClick={onStop}>
        {t('satellite-dates.stop', 'Stop')}
      </button>
    </p>
  )
}

interface LeftToDownloadProps {
  count: number
  trouble: Trouble | null
  onGoOn?: () => void
}

/** What a download cut or stopped left, and why. */
function LeftToDownload({ count, trouble, onGoOn }: LeftToDownloadProps) {
  if (!count) return null
  return (
    <p className="oim-sd-note">
      {trouble && <span className="oim-sd-problem">{troubleText(trouble)} </span>}
      {tn(
        'satellite-dates.left',
        '{{count}} date left to download.',
        '{{count}} dates left to download.',
        count
      )}{' '}
      {onGoOn && (
        <button type="button" className="oim-details-link" onClick={onGoOn}>
          {t('satellite-dates.go-on', 'Go on')}
        </button>
      )}
    </p>
  )
}

function troubleText(trouble: Trouble): string {
  return {
    offline: t('satellite-dates.trouble.offline', 'The images couldn’t be reached.'),
    none: t('satellite-dates.trouble.none', 'A date has no image after all.'),
    disk: t('satellite-dates.trouble.disk', 'The images couldn’t be written to the disk.')
  }[trouble]
}
