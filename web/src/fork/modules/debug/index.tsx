// Fork: a debug box for checking how the map behaves, switched on in Settings
// ("Show debug info", kept in this browser): the zoom, the centre, the scale and
// metres per pixel, whether tiles are loading, the screen, how many style layers
// are drawn, and under the pointer its position and the features there (style
// layer, tile layer, id). Bottom right above the credits, a fixed size (what changes
// doesn't move it); updated as the map moves. While on, a clicked feature's details
// end with a "Debug info" section: its layer, source, every property, its page on
// OpenStreetMap; and where its data comes from (ui/details.tsx).
import { type ReactNode, useEffect, useState } from 'react'
import type { Map, MapGeoJSONFeature } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import { debugMode } from '../../services/debug-mode.ts'
import type { ForkModule } from '../../types.ts'
import { DetailsLine, addDetailsExtra } from '../../ui/details.tsx'
import { slotIn } from '../../ui/react/mount.tsx'
import { useChanges } from '../../ui/react/use-changes.ts'
import { addSettingsSection } from '../../ui/settings.tsx'
import { debugInfo, featureRows, osmUrl } from './info.ts'
import './debug.css'

// Rows kept for the features under the pointer (describeFeatures lists 6 and "… more").
const UNDER_ROWS = 7
/** Its section's place in Settings: last. */
const SETTINGS_ORDER = 200

type Pointer = Parameters<typeof debugInfo>[1]
type Info = ReturnType<typeof debugInfo>

/** What the box shows, worked out again as the map or the pointer moves (once a frame
 * at most). */
function useDebugInfo(map: Map): Info {
  const [info, setInfo] = useState(() => debugInfo(map, null))
  useEffect(() => {
    let pointer: Pointer = null
    let frame = 0
    const draw = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0
        setInfo(debugInfo(map, pointer))
      })
    }
    const moved = (e: { lngLat: { lng: number; lat: number }; point: { x: number; y: number } }) => {
      pointer = { lng: e.lngLat.lng, lat: e.lngLat.lat, x: e.point.x, y: e.point.y }
      draw()
    }
    const left = () => {
      pointer = null
      draw()
    }
    const events = ['move', 'zoom', 'data', 'idle', 'styledata'] as const
    for (const event of events) map.on(event, draw)
    map.on('mousemove', moved)
    map.getCanvas().addEventListener('mouseleave', left)
    return () => {
      cancelAnimationFrame(frame)
      for (const event of events) map.off(event, draw)
      map.off('mousemove', moved)
      map.getCanvas().removeEventListener('mouseleave', left)
    }
  }, [map])
  return info
}

function DebugBox({ map }: { map: Map }) {
  const info = useDebugInfo(map)
  // Always the same rows, so the box keeps its size as the pointer moves.
  const under = Array.from({ length: UNDER_ROWS }, (_, at) => info.under[at])
  return (
    <div className="oim-debug" aria-live="off">
      <Line label={t('debug.zoom', 'Zoom')}>{info.zoom}</Line>
      <Line label={t('debug.centre', 'Centre')}>{info.centre}</Line>
      <Line label={t('debug.scale', 'Scale')}>{`${info.scale} · ${info.metresPerPixel} m/px`}</Line>
      <Line label={t('debug.tiles', 'Tiles')}>{info.tiles}</Line>
      <Line label={t('debug.layers', 'Style layers')}>{info.layers}</Line>
      <Line label={t('debug.screen', 'Screen')}>{info.screen}</Line>
      <Line label={t('debug.pointer', 'Pointer')}>{info.pointer}</Line>
      <b>{t('debug.under', 'Under the pointer')}</b>
      {under.map((feature, at) => (
        <div key={at} className="oim-debug-feature">
          {feature}
        </div>
      ))}
    </div>
  )
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <b>{label} </b>
      {children}
    </div>
  )
}

function DebugBoxWhenOn({ map }: { map: Map }) {
  useChanges(debugMode)
  return debugMode.on && <DebugBox map={map} />
}

/** A feature's details while debugging: marked as such, then its rows and its page on
 * OpenStreetMap (the panel shows neither: ui/details.css). */
function DebugDetails({ feature }: { feature: MapGeoJSONFeature }) {
  useChanges(debugMode)
  if (!debugMode.on) return null
  const url = osmUrl(feature.properties)
  return (
    <section className="oim-debug-details">
      <h4>{t('debug.details', 'Debug info')}</h4>
      <table className="item_info">
        <tbody>
          {featureRows(feature).map(([key, value]) => (
            <DetailsLine key={key} label={key} value={value} />
          ))}
        </tbody>
      </table>
      {url && (
        <a href={url} target="_blank" rel="noreferrer">
          {t('debug.openstreetmap', 'View on OpenStreetMap')}
        </a>
      )}
    </section>
  )
}

function DebugSetting() {
  useChanges(debugMode)
  return (
    <section className="oim-debug-settings">
      <h3>{t('debug.title', 'Debug')}</h3>
      <label>
        <input
          type="checkbox"
          checked={debugMode.on}
          onChange={(event) => debugMode.set(event.target.checked)}
        />{' '}
        {t('debug.show', 'Show debug info on the map (zoom, scale, tiles, what is under the pointer)')}
      </label>
    </section>
  )
}

const debug: ForkModule = {
  init: ({ map }) => {
    slotIn(map.getContainer(), <DebugBoxWhenOn map={map} />)
    addDetailsExtra('section', DebugDetails)
    addSettingsSection({ content: <DebugSetting />, order: SETTINGS_ORDER })
  }
}

export default debug
