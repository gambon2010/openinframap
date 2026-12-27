// Fork: the directory's filters on a place shown on the map: around a point clicked on
// it, inside an area of My layers.
import type { Map } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import { mapMode } from '../../services/map-mode.ts'
import { FormRow } from '../../ui/form.tsx'
import { useCommitted } from '../../ui/react/committed.ts'
import { useChanges } from '../../ui/react/use-changes.ts'
import { type Near, nearOf, nearText } from './filters.ts'
import type { Directory } from './state.ts'

const PICKING = 'directory-point'
const FIRST_KM = 5
/** The backend's farthest (directory/filters.py FARTHEST_KM). */
const FARTHEST_KM = 500

/** The next click on the map is the point (Escape: none). */
function pickPoint(map: Map, directory: Directory) {
  mapMode.enter({
    name: PICKING,
    cursor: 'crosshair',
    click: ({ lngLat }) => {
      const km = nearOf(directory.filters.near)?.km ?? FIRST_KM
      // Once this click has gone round: it isn't on what's under it.
      setTimeout(() => mapMode.leave(PICKING))
      directory.set('near', nearText({ lon: lngLat.lng, lat: lngLat.lat, km }))
    },
    exit: () => directory.notify()
  })
  directory.notify()
  // The canvas takes the keys: Escape stops it, not the page's.
  map.getCanvas().focus()
}

export function NearRow({ directory, map }: { directory: Directory; map: Map }) {
  useChanges(directory)
  const near = nearOf(directory.filters.near)
  const picking = mapMode.current === PICKING
  return (
    <FormRow
      label={t('directory.near', 'Around')}
      help={t('directory.near-help', 'Within a distance of a point of the map')}
      onRemove={near ? () => directory.set('near', '') : undefined}
    >
      <span className="oim-directory-span">
        {near && <Distance near={near} onChange={(changed) => directory.set('near', nearText(changed))} />}
        <button
          type="button"
          className="oim-button"
          disabled={picking}
          onClick={() => pickPoint(map, directory)}
        >
          {picking
            ? t('directory.click-map', 'Click on the map…')
            : t('directory.pick-point', 'Pick on the map')}
        </button>
      </span>
    </FormRow>
  )
}

function Distance({ near, onChange }: { near: Near; onChange: (near: Near) => void }) {
  const field = useCommitted<HTMLInputElement>(String(near.km), (typed, input) => {
    const km = Number(typed)
    if (km > 0 && km <= FARTHEST_KM) onChange({ ...near, km })
    else input.value = String(near.km)
  })
  return (
    <>
      <input
        type="number"
        ref={field}
        min="0.1"
        max={FARTHEST_KM}
        step="any"
        defaultValue={near.km}
        aria-label={t('directory.distance', 'Distance in kilometres')}
      />
      km
    </>
  )
}

/** Shown once a search was asked from an area's menu in My layers. */
export function InsideRow({ directory }: { directory: Directory }) {
  if (!directory.filters.inside) return null
  return (
    <FormRow label={t('directory.inside', 'Inside')} onRemove={() => directory.set('inside', '')}>
      <span>{directory.names.get('inside') ?? t('directory.inside-area', 'inside an area')}</span>
    </FormRow>
  )
}
