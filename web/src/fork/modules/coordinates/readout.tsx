// Fork: where the cursor is, at the bottom left next to the scale: latitude, longitude, the
// military grid reference (MGRS, to the metre), the ground's height and slope
// (ground.ts), the magnetic declination, and how far and which way it is from the
// last click (readings.ts; Escape forgets the click). G copies the grid reference
// under the cursor (the pointer stays where it is), which the readout's tooltip says.
import { useEffect, useEffectEvent, useState } from 'react'
import clsx from 'clsx'
import type { Map, MapMouseEvent } from 'maplibre-gl'
import type { LngLat } from '../../core/earth.ts'
import { t } from '../../core/i18n.ts'
import { formatLatLng, toMgrs } from '../../core/mgrs.ts'
import { type Ground, formatHeight, formatSlope } from '../../services/elevation.ts'
import { measurePrefs } from '../../services/measure-prefs.ts'
import { useChanges } from '../../ui/react/use-changes.ts'
import { groundFollower } from './ground.ts'
import { formatDeclination, fromPoint } from './readings.ts'

/** How long the grid reference copied is marked so. */
const COPIED_MS = 1200

/** Whether the pointer is on the map (not on a panel over it). */
const overMap = (map: Map) => map.getCanvas().matches(':hover')

export function CoordinatesReadout({ map }: { map: Map }) {
  useChanges(measurePrefs)
  const place = useCursor(map)
  const ground = useGround(place)
  const lastClick = useLastClick(map)
  const [lng, lat] = place
  const grid = toMgrs(lng, lat)
  const copied = useCopyOnKey(map, grid)
  return (
    <div
      className={clsx('maplibregl-ctrl oim-coords', copied && 'copied')}
      title={t('measure.copy-grid-tip', 'G: copy grid at pointer')}
    >
      <span className="oim-coords-latlng">{formatLatLng(lng, lat)}</span>
      <span className="oim-coords-mgrs">{grid ?? '—'}</span>
      <span className="oim-coords-height" title={t('coordinates.height', 'Height of the ground')}>
        {ground && `${t('coordinates.height-short', 'Alt')} ${formatHeight(ground.elevation)}`}
      </span>
      <span className="oim-coords-slope" title={t('coordinates.slope', 'Slope of the ground')}>
        {ground && `${t('coordinates.slope-short', 'Slope')} ${formatSlope(ground.slope)}`}
      </span>
      <span
        className="oim-coords-declination"
        title={t('coordinates.declination', 'Magnetic declination: where a compass points, from true north')}
      >
        {`${t('coordinates.declination-short', 'Decl')} ${formatDeclination(lng, lat)}`}
      </span>
      <span
        className="oim-coords-from"
        title={t('coordinates.from-click', 'From the last click: distance and bearing (Escape forgets it)')}
      >
        {lastClick &&
          `${t('coordinates.from-click-short', 'From click')} ${fromPoint(lastClick, place, measurePrefs.north)}`}
      </span>
    </div>
  )
}

/** Where the cursor is (once a frame at most); off the map, or on a touch screen, the
 * map's centre. */
function useCursor(map: Map): LngLat {
  const centreOf = (): LngLat => [map.getCenter().lng, map.getCenter().lat]
  const [place, setPlace] = useState<LngLat>(centreOf)
  const toCentre = useEffectEvent(() => setPlace(centreOf()))
  useEffect(() => {
    let frame = 0
    const moved = (e: MapMouseEvent) => {
      frame ||= requestAnimationFrame(() => {
        frame = 0
        setPlace([e.lngLat.lng, e.lngLat.lat])
      })
    }
    const left = () => toCentre()
    const mapMoved = () => {
      if (!overMap(map)) toCentre()
    }
    map.on('mousemove', moved)
    map.on('moveend', mapMoved)
    map.getCanvas().addEventListener('mouseleave', left)
    return () => {
      cancelAnimationFrame(frame)
      map.off('mousemove', moved)
      map.off('moveend', mapMoved)
      map.getCanvas().removeEventListener('mouseleave', left)
    }
  }, [map])
  return place
}

/** The ground at the last place the cursor rested (ground.ts). */
function useGround([lng, lat]: LngLat): Ground | null {
  const [ground, setGround] = useState<Ground | null>(null)
  const [follow] = useState(() => groundFollower(setGround))
  useEffect(() => follow(lng, lat), [follow, lng, lat])
  return ground
}

/** The last click on the map, distances and bearings are from; none at first, nor after
 * Escape. */
function useLastClick(map: Map): LngLat | null {
  const [click, setClick] = useState<LngLat | null>(null)
  useEffect(() => {
    const clicked = (e: MapMouseEvent) => setClick([e.lngLat.lng, e.lngLat.lat])
    const forget = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setClick(null)
    }
    map.on('click', clicked)
    document.addEventListener('keydown', forget)
    return () => {
      map.off('click', clicked)
      document.removeEventListener('keydown', forget)
    }
  }, [map])
  return click
}

/** G: copies the grid reference under the cursor; whether it just was. */
function useCopyOnKey(map: Map, grid: string | null): boolean {
  const [copied, setCopied] = useState(false)
  const pressed = useEffectEvent((e: KeyboardEvent) => {
    if (e.key.toLowerCase() !== 'g' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
    if (isTyping(e.target) || !overMap(map)) return
    e.preventDefault()
    // Refused by the browser: not marked as copied.
    if (grid)
      void navigator.clipboard?.writeText(grid).then(
        () => setCopied(true),
        () => undefined
      )
  })
  useEffect(() => {
    const key = (e: KeyboardEvent) => pressed(e)
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])
  return copied
}

/** Whether a key goes into a text field (then it's typing, not a shortcut). */
export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || !el.tagName) return false
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
}
