// Fork: the directory's results as a list: a page at a time, in the order chosen, all of
// them, those the map shows or those at one place; a line opens its result's card. All of
// it as a CSV file, or copied into a layer of My layers.
import { useEffect, useMemo, useState } from 'react'
import type { Map } from 'maplibre-gl'
import { t, tn } from '../../core/i18n.ts'
import { makeLayer } from '../../services/requests.ts'
import { tell } from '../../ui/ask.tsx'
import { Select } from '../../ui/form.tsx'
import { useLoaded } from '../../ui/react/use-loaded.ts'
import { type FoundResult, type Page, askPage, directoryUrl, problemText } from './backend.ts'
import { openFound } from './clicks.ts'
import { MOST_COPIED, MOST_IN_FILE, PER_PAGE } from './directory.constants.ts'
import type { Filters } from './filters.ts'
import { detailsOf, keyOf, notesOf } from './result-text.ts'
import type { Directory, ListView, Sort } from './state.ts'

/** How close the map comes to a result it didn't show. */
const RESULT_ZOOM = 14

interface ListProps {
  directory: Directory
  map: Map
  view: ListView
  filters: Filters
}

export function ResultList({ directory, map, view, filters }: ListProps) {
  const bounds = useBounds(map, view.inView)
  const question = useMemo(
    () => ({ filters, view: { ...parametersOf(view, map), ...(bounds && { bounds }) } }),
    [filters, view, bounds, map]
  )
  const page = useLoaded(pageOf, question)
  return (
    <>
      <ListControls directory={directory} view={view} sorts={sortsOf(filters)} />
      {view.place && (
        <p className="oim-directory-note">
          {t('directory.at-place', 'Those at this address.')}{' '}
          <button
            type="button"
            className="oim-details-link"
            onClick={() => directory.show({ place: undefined })}
          >
            {t('directory.show-all', 'Show them all')}
          </button>
        </p>
      )}
      {typeof page === 'string' && <p className="oim-directory-note">{page}</p>}
      {page === null && <Listing />}
      {page !== null && typeof page !== 'string' && (
        <>
          <ul className="oim-directory-list">
            {page.results.map((result) => (
              <ResultLine key={keyOf(result)} result={result} map={map} />
            ))}
          </ul>
          <Pages directory={directory} page={view.page} count={page.count} />
        </>
      )}
      <Exports directory={directory} filters={filters} />
    </>
  )
}

function Listing() {
  return (
    <p className="oim-directory-note">
      <span className="oim-spinner" />
      {t('directory.listing', 'Listing…')}
    </p>
  )
}

interface Question {
  filters: Filters
  view: Record<string, string>
}

/** A page of the list, or why there's none. */
const pageOf = ({ filters, view }: Question): Promise<Page | string> =>
  askPage(filters, view).catch(problemText)

/** The list's view as the backend takes it; the nearest are those near the map's middle
 * when it's asked. */
function parametersOf({ sort, page, place }: ListView, map: Map): Record<string, string> {
  const { lng, lat } = map.getCenter()
  return {
    sort,
    page: String(page),
    size: String(PER_PAGE),
    centre: `${lng.toFixed(5)}~${lat.toFixed(5)}`,
    ...(place && { place })
  }
}

/** What the map shows, as it moves ("west~south~east~north"), while it's `followed`. */
function useBounds(map: Map, followed: boolean): string | null {
  const [bounds, setBounds] = useState(() => boundsOf(map))
  useEffect(() => {
    if (!followed) return
    const moved = () => setBounds(boundsOf(map))
    moved()
    map.on('moveend', moved)
    return () => {
      map.off('moveend', moved)
    }
  }, [map, followed])
  return followed ? bounds : null
}

const boundsOf = (map: Map): string =>
  map
    .getBounds()
    .toArray()
    .flat()
    .map((degrees) => degrees.toFixed(5))
    .join('~')

/** The orders a list can have: people by when they were born and how many companies they
 * run, companies by when they opened and their employees. */
function sortsOf({ people }: Filters): [Sort, string][] {
  return [
    ['near', t('directory.sort.near', 'Nearest first')],
    [
      'newest',
      people ? t('directory.sort.youngest', 'Youngest first') : t('directory.sort.newest', 'Newest first')
    ],
    ['oldest', t('directory.sort.oldest', 'Oldest first')],
    [
      'largest',
      people
        ? t('directory.sort.most-companies', 'Most companies first')
        : t('directory.sort.largest', 'Most employees first')
    ]
  ]
}

interface ListControlsProps {
  directory: Directory
  view: ListView
  sorts: [Sort, string][]
}

function ListControls({ directory, view, sorts }: ListControlsProps) {
  return (
    <div className="oim-directory-controls">
      <Select
        field="sort"
        aria-label={t('directory.sort.label', 'Order')}
        options={sorts}
        value={view.sort}
        onChange={(sort) => directory.show({ sort: sort as Sort })}
      />
      <label>
        <input
          type="checkbox"
          checked={view.inView}
          onChange={(event) => directory.show({ inView: event.target.checked })}
        />{' '}
        {t('directory.in-view', 'In view')}
      </label>
    </div>
  )
}

function ResultLine({ result, map }: { result: FoundResult; map: Map }) {
  const open = () => {
    const [lon, lat] = result.geometry.coordinates
    if (!map.getBounds().contains([lon, lat]))
      map.flyTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), RESULT_ZOOM) })
    openFound(result)
  }
  return (
    <li>
      <button type="button" onClick={open}>
        <span>{result.name}</span>
        <small>{detailsOf(result)}</small>
      </button>
    </li>
  )
}

function Pages({ directory, page, count }: { directory: Directory; page: number; count: number }) {
  if (!count) return <p className="oim-directory-note">{t('directory.none-here', 'None here.')}</p>
  const first = page * PER_PAGE + 1
  const last = Math.min(count, first + PER_PAGE - 1)
  return (
    <div className="oim-directory-pages">
      <button
        type="button"
        className="oim-button"
        disabled={page === 0}
        onClick={() => directory.show({ page: page - 1 })}
      >
        {t('directory.previous', 'Previous')}
      </button>
      <span>
        {t('directory.range', '{{first}}–{{last}} of {{count}}', {
          first: first.toLocaleString(),
          last: last.toLocaleString(),
          count: count.toLocaleString()
        })}
      </span>
      <button
        type="button"
        className="oim-button"
        disabled={last === count}
        onClick={() => directory.show({ page: page + 1 })}
      >
        {t('directory.next', 'Next')}
      </button>
    </div>
  )
}

/** All that was found, elsewhere: a file, a layer of My layers. */
function Exports({ directory, filters }: { directory: Directory; filters: Filters }) {
  const count = directory.found?.result.count ?? 0
  const copy = () => void copyToLayer(filters, directory.title)
  return (
    <div className="oim-directory-exports">
      {count <= MOST_IN_FILE && (
        <a className="oim-button" href={directoryUrl('file', filters)} download>
          {t('directory.csv', 'CSV file')}
        </a>
      )}
      {count <= MOST_COPIED && (
        <button type="button" className="oim-button" onClick={copy}>
          {t('directory.copy', 'Copy to My layers')}
        </button>
      )}
    </div>
  )
}

async function copyToLayer(filters: Filters, name: string) {
  const page = await askPage(filters, { size: String(MOST_COPIED) }).catch(problemText)
  if (typeof page === 'string') {
    void tell(page)
    return
  }
  makeLayer.ask({ name, points: page.results.map(pointOf) })
  void tell(
    tn(
      'directory.copied',
      '{{count}} marker added to My layers, in “{{name}}”.',
      '{{count}} markers added to My layers, in “{{name}}”.',
      page.results.length,
      { name }
    )
  )
}

/** A result as a marker, what's known of it in its notes. */
function pointOf(result: FoundResult) {
  const [lon, lat] = result.geometry.coordinates
  return { name: result.name, notes: notesOf(result), lon, lat }
}
