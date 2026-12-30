// Fork: the satellite dates' saved places, and choosing a new one on the map.
import { useState } from 'react'
import { t, tn } from '../../core/i18n.ts'
import { askForText, askToConfirm } from '../../ui/ask.tsx'
import { type MenuItem, contextMenuHandlers } from '../../ui/context-menu.tsx'
import { FormRow, type Option, Select } from '../../ui/form.tsx'
import { type Place, deletePlace, renamePlace } from './backend.ts'
import { dayWords } from './days.ts'
import type { PanelProps } from './panel.tsx'
import type { SavedPlaces } from './places.ts'
import { SIZES, kilometresAcross } from './squares.ts'

const BYTES_PER_MB = 1_000_000

export function PlacesList({ places, outlines, map, goTo }: PanelProps) {
  const { all, isWritable } = places
  return (
    <>
      {isWritable ? (
        <NewPlace {...{ places, outlines, map }} />
      ) : (
        <p className="oim-sd-note">
          {t('satellite-dates.only-saved', 'Run from a drive: the images saved show, none can be added.')}
        </p>
      )}
      <h3>{t('satellite-dates.places', 'Saved places')}</h3>
      {!all.length && (
        <p className="oim-sd-note">
          {t('satellite-dates.no-places', 'None yet. Images downloaded for a place are kept here.')}
        </p>
      )}
      <ul className="oim-sd-places">
        {all.map((place) => (
          <li key={place.id}>
            <button
              type="button"
              onClick={() => goTo(place)}
              {...contextMenuHandlers(() => menuOf(place, places))}
            >
              <span>{place.name}</span>
              <small>{summaryOf(place)}</small>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

function NewPlace({ places, outlines, map }: Pick<PanelProps, 'places' | 'outlines' | 'map'>) {
  const [across, setAcross] = useState(1)
  const [isChoosing, setChoosing] = useState(false)
  const choose = (size: number) => {
    setChoosing(true)
    outlines.choose(
      size,
      (area) => places.goTo(area),
      () => setChoosing(false)
    )
  }
  const resize = (value: string) => {
    const size = Number(value)
    setAcross(size)
    if (isChoosing) choose(size)
  }
  return (
    <>
      <FormRow label={t('satellite-dates.size', 'Size')}>
        <Select field="size" value={String(across)} onChange={resize} options={sizes(map.getCenter().lat)} />
      </FormRow>
      <button
        type="button"
        className="oim-button primary"
        onClick={() => (isChoosing ? outlines.stopChoosing() : choose(across))}
      >
        {isChoosing
          ? t('satellite-dates.stop-choosing', 'Cancel')
          : t('satellite-dates.choose', 'Choose a place on the map')}
      </button>
      <p className="oim-sd-note" aria-live="polite">
        {isChoosing
          ? t('satellite-dates.choosing', 'Click the map: the yellow square is what you’ll get.')
          : t(
              'satellite-dates.what',
              'Recent images of a place at several dates (Sentinel-2: 10 m a pixel, every few days).'
            )}
      </p>
    </>
  )
}

function sizes(latitude: number): Option[] {
  return SIZES.map((across) => {
    const km = kilometresAcross(across, latitude).toFixed(across === 1 ? 1 : 0)
    return [String(across), `${km} × ${km} km`]
  })
}

/** "12 dates, the last one 11 Dec 2026", or that it's still downloading. */
function summaryOf({ days, download }: Place): string {
  if (download?.running)
    return t('satellite-dates.downloading', 'Downloading: {{done}} of {{total}}', { ...download })
  const last = days.at(-1)
  if (!last) return t('satellite-dates.nothing-yet', 'No image yet')
  return tn(
    'satellite-dates.dates',
    '{{count}} date: {{last}}',
    '{{count}} dates, the last {{last}}',
    days.length,
    { last: dayWords(last) }
  )
}

function menuOf(place: Place, places: SavedPlaces): MenuItem[] {
  return [
    { label: t('satellite-dates.rename', 'Rename…'), run: () => void askName(place, places) },
    {
      label: t('satellite-dates.delete', 'Delete…'),
      danger: true,
      disabled: !place.may_delete || !places.isWritable,
      run: () => void askToDelete(place, places)
    }
  ]
}

async function askName(place: Place, places: SavedPlaces) {
  const title = t('satellite-dates.rename-title', 'Rename the place')
  const name = await askForText(title, t('satellite-dates.name', 'Name'), place.name)
  if (name) await places.change(() => renamePlace(place.id, name))
}

async function askToDelete(place: Place, places: SavedPlaces) {
  const size = Math.max(1, Math.round(place.bytes / BYTES_PER_MB))
  const sure = await askToConfirm(
    t('satellite-dates.delete-title', 'Delete “{{name}}”?', { name: place.name }),
    t(
      'satellite-dates.delete-what',
      'Its images are deleted, for everyone ({{size}} MB). They could be downloaded again.',
      { size }
    ),
    t('satellite-dates.delete-confirm', 'Delete the place and its images')
  )
  if (sure) await places.change(() => deletePlace(place.id))
}
