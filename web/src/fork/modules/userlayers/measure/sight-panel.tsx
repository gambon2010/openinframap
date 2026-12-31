// Fork: a line of sight's profile in a split screen, opened from its card
// (kinds/measure-card.tsx): a bubble over the right half of the screen, clear of the
// toolbar and the map's buttons, with the line's settings and the chart
// (sight-chart.tsx; beside it: sight-panel-content.tsx). It follows its line: moved,
// its heights changed (here or undone), it asks again, a spinner showing meanwhile;
// deleted, it closes. The map on the left is fitted to the line (MapLibre's camera
// padding; the line is My layers' own drawing, hidden with its layer); hovering the
// chart marks that spot on the map. Closing it gives the map back its whole width.
import { useState } from 'react'
import clsx from 'clsx'
import type { GeoJSONSource, LngLatBoundsLike, Map } from 'maplibre-gl'
import type { Changing } from '../../../core/changes.ts'
import { t } from '../../../core/i18n.ts'
import type { LngLat } from '../../../core/earth.ts'
import { debugMode } from '../../../services/debug-mode.ts'
import { Panel } from '../../../ui/panel.tsx'
import { type Unmount, slotIn } from '../../../ui/react/mount.tsx'
import { useChanges } from '../../../ui/react/use-changes.ts'
import type { UserFeature } from '../model/model.ts'
import { measurementOf } from './features.ts'
import { SightRadio } from '../radio/sight-radio.tsx'
import { SightChart } from './sight-chart.tsx'
import { DebugSection, Legend, Settings, describe, sightNote } from './sight-panel-content.tsx'
import {
  type ProfilePoint,
  type SightResult,
  type SightSettings,
  pointAlong,
  sightSettingsOf
} from './sight.ts'
import { sightVerdict } from './sight-verdict.ts'
import { useSight } from './use-sight.ts'
import './sight-panel.css'

const HOVER_SOURCE = 'oim-ul-sight-hover'
/** Room around the line when the map is fitted to it (pixels). */
const FIT_PADDING = 60

/** My layers' items, as the panel needs them to follow its line (index.tsx). */
interface SightItems {
  map: Map
  item: (id: string) => UserFeature | undefined
  /** Says when they change. */
  changes: Changing
}

/** A line of sight as the panel shows it, from its item. */
interface SightLine {
  title: string
  from: LngLat
  to: LngLat
  settings: SightSettings
}

let items: SightItems | null = null
let removePanel: Unmount | null = null

/** Given when My layers starts (index.tsx): the map, and the items to follow. */
export function connectSightPanel(sightItems: SightItems) {
  items = sightItems
}

/** Opens a line of sight's profile; `update` saves changed heights on its item. */
export function openSightPanel(itemId: string, update: (changes: Partial<SightSettings>) => void) {
  const line = items && lineOf(items, itemId)
  if (!items || !line) return
  const { map, changes } = items
  // Another line's panel: this one takes its place, and keeps the map.
  removePanel?.()
  const remove = slotIn(
    document.body,
    <SightPanel items={items} itemId={itemId} onSettings={update} onClose={() => close(map)} />
  )
  const stopFollowing = changes.onChange(() => {
    if (items && !lineOf(items, itemId)) close(map)
  })
  removePanel = () => {
    stopFollowing()
    remove()
    removeHover(map)
  }
  const panel = document.querySelector('.oim-ul-sight-panel')
  if (panel) fitMapTo(map, line, panel)
}

/** The panel gone, the map back to its whole width. */
function close(map: Map) {
  removePanel?.()
  removePanel = null
  map.easeTo({ padding: { top: 0, bottom: 0, left: 0, right: 0 } })
}

/** The line as it is now; null once it's gone. */
function lineOf({ item }: SightItems, itemId: string): SightLine | null {
  const found = item(itemId)
  return found ? sightLineOf(found) : null
}

/** The line of sight an item is (null: not one, or not two points yet). */
function sightLineOf(item: UserFeature): SightLine | null {
  const m = measurementOf(item)
  if (!m || m.type !== 'sight' || m.points.length < 2) return null
  return {
    title: String(item.properties.name || t('userlayers.what.measure-sight', 'Line of sight')),
    from: m.points[0],
    to: m.points[m.points.length - 1],
    settings: sightSettingsOf(item.properties)
  }
}

interface SightPanelProps {
  items: SightItems
  itemId: string
  onSettings: (changes: Partial<SightSettings>) => void
  onClose: () => void
}

function SightPanel({ items, itemId, onSettings, onClose }: SightPanelProps) {
  useChanges(items.changes)
  const line = lineOf(items, itemId)
  // Gone: the panel is being closed.
  if (!line) return null
  return (
    <Panel className="oim-ul-sight-panel" title={line.title} onClose={onClose}>
      <Answer map={items.map} line={line} onSettings={onSettings} />
    </Panel>
  )
}

interface AnswerProps {
  map: Map
  line: SightLine
  onSettings: SightPanelProps['onSettings']
}

/** The line's answer as it is now; the last one stays, faded, under a spinner while
 * it's asked again. */
function Answer({ map, line, onSettings }: AnswerProps) {
  const answer = useSight(line.from, line.to, line.settings)
  const [last, setLast] = useState(answer)
  if (answer && answer !== last) setLast(answer)
  const asking = !answer
  const known = last?.result && last.result.target_seen !== null ? last.result : null
  return (
    <>
      <strong className="oim-ul-sight-verdict">
        {asking && (
          <>
            <span className="oim-spinner" aria-hidden="true" />
            {t('userlayers.sight-asking', 'Looking at the terrain…')}
          </>
        )}
        {!asking && known && sightVerdict(known, line.settings)}
      </strong>
      <Settings settings={line.settings} onChange={onSettings} />
      <SightRadio from={line.from} to={line.to} settings={line.settings} onSettings={onSettings} />
      <Legend radio={Boolean(line.settings.radio)} />
      {known && last && <Profile key={last.question} map={map} line={line} result={known} asking={asking} />}
      {!asking && !known && (
        <div className="oim-ul-sight-chart-box">
          {t('userlayers.sight-unknown', 'No terrain here: no answer.')}
        </div>
      )}
    </>
  )
}

interface ProfileProps {
  map: Map
  line: SightLine
  result: SightResult
  asking: boolean
}

/** The chart, what's under its pointer (there and on the map), and its notes. */
function Profile({ map, line, result, asking }: ProfileProps) {
  useChanges(debugMode)
  // undefined: not pointed at yet.
  const [pointed, setPointed] = useState<ProfilePoint | null>()
  const length = result.profile[result.profile.length - 1]?.[0] || 1
  const show = (point: ProfilePoint | null) => {
    setPointed(point)
    showHover(map, point && pointAlong(line.from, line.to, point[0], length))
  }
  const hint = t('userlayers.sight-hover-hint', 'Point at the chart to see the place on the map.')
  return (
    <>
      <div className={clsx('oim-ul-sight-chart-box', asking && 'asking')}>
        <SightChart result={result} megahertz={line.settings.radio?.frequency} onPoint={show} />
      </div>
      <div className="oim-ul-sight-readout">
        {!asking && pointed === undefined && hint}
        {!asking && pointed && describe(pointed, result, debugMode.on)}
      </div>
      <p className="oim-ul-sight-note">{sightNote(result, line.settings)}</p>
      {debugMode.on && <DebugSection result={result} settings={line.settings} />}
    </>
  )
}

/** The map beside the bubble, fitted to the line. */
function fitMapTo(m: Map, line: SightLine, panel: Element) {
  const covered = m.getContainer().getBoundingClientRect().right - panel.getBoundingClientRect().left
  m.setPadding({ top: 0, bottom: 0, left: 0, right: Math.max(0, covered) })
  const bounds: LngLatBoundsLike = [
    [Math.min(line.from[0], line.to[0]), Math.min(line.from[1], line.to[1])],
    [Math.max(line.from[0], line.to[0]), Math.max(line.from[1], line.to[1])]
  ]
  // Clear of the left column's panels too (My layers, this line's card).
  m.fitBounds(bounds, {
    padding: {
      top: FIT_PADDING,
      bottom: FIT_PADDING,
      right: FIT_PADDING,
      left: leftPanelsEdge(m) + FIT_PADDING
    }
  })
}

/** Where the left column's open panels end (pixels from the map's left edge). */
function leftPanelsEdge(m: Map): number {
  const left = m.getContainer().getBoundingClientRect().left
  // Each in its holder (ui/left-column.tsx), which has no box of its own.
  const panels = [
    ...m.getContainer().querySelectorAll('.maplibregl-ctrl-top-left [data-left-order] .maplibregl-ctrl')
  ]
  const edges = panels.map((panel) => panel.getBoundingClientRect().right - left)
  return Math.max(0, ...edges)
}

/** The spot under the chart's pointer on the map (null: none). */
function showHover(m: Map, at: LngLat | null) {
  const data: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: at ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties: {} }] : []
  }
  const source = m.getSource(HOVER_SOURCE) as GeoJSONSource | undefined
  if (source) {
    source.setData(data)
    return
  }
  m.addSource(HOVER_SOURCE, { type: 'geojson', data })
  m.addLayer({
    id: HOVER_SOURCE,
    type: 'circle',
    source: HOVER_SOURCE,
    paint: {
      'circle-radius': 8,
      'circle-color': '#fff',
      'circle-stroke-color': '#111',
      'circle-stroke-width': 3
    }
  })
}

function removeHover(m: Map) {
  if (m.getLayer(HOVER_SOURCE)) m.removeLayer(HOVER_SOURCE)
  if (m.getSource(HOVER_SOURCE)) m.removeSource(HOVER_SOURCE)
}
