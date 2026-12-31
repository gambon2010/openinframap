// Fork: towers numbered along their lines (web-backend/src/fork/tower_numbers/):
// a short label from zoom 15, their ref cut down to its number or their number
// (the tower_number tile layer; upstream's tower and pole labels, which can be a
// whole sentence put in ref, are hidden), and "Tower 23 of 61 on A - B, counted
// from A" in a tower's details.
import { Map, MapGeoJSONFeature } from 'maplibre-gl'
import { BACKEND_BASE_URL } from '../../config.ts'
import { t } from '../../core/i18n.ts'
import { onEachStyle } from '../../core/map-style.ts'
import { useLoaded } from '../../ui/react/use-loaded.ts'
import { LayerSpecificationWithZIndex } from '../../../style/types.ts'
import { font, text_paint } from '../../../style/common.ts'
import { TOWER_NUMBER_LAYER } from './towers.constants.ts'

interface TowerLine {
  /** "23", or "23a" for a tower added later between 23 and 24. */
  number: string
  total: number
  voltage_kv: number
  name: string | null
  start: string | null
  end: string | null
}

// Upstream's layers labelling towers and poles with their ref (and a pole's name).
const UPSTREAM_LABELS = ['power_tower', 'power_pole']

/** Hide upstream's tower and pole labels: the tower_number layer labels them. */
export function hideUpstreamTowerLabels(map: Map) {
  const hide = () => {
    for (const id of UPSTREAM_LABELS) if (map.getLayer(id)) map.setLayoutProperty(id, 'text-field', '')
  }
  onEachStyle(map, hide)
}

export function towerNumberLayers(): LayerSpecificationWithZIndex[] {
  return [
    {
      // Just above upstream's towers (power_tower, 264), which label their ref.
      zorder: 266,
      id: TOWER_NUMBER_LAYER,
      type: 'symbol',
      source: 'power',
      'source-layer': 'tower_number',
      minzoom: 15,
      layout: {
        'text-field': ['coalesce', ['get', 'text'], ['to-string', ['get', 'number']]],
        'text-font': font,
        'text-size': ['interpolate', ['linear'], ['zoom'], 16, 10, 21, 14],
        'text-optional': true,
        'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
        'text-radial-offset': 1
      },
      paint: text_paint
    }
  ]
}

/** "Tower 23 of 61 on A - B (225 kV), counted from A." */
export function describeTower(line: TowerLine): string {
  const name =
    line.name || (line.start && line.end ? `${line.start} – ${line.end}` : t('tower.unnamed-line', 'a line'))
  const text = t('tower.number', 'Tower {{number}} of {{total}} on {{name}} ({{kv}} kV)', {
    number: line.number,
    total: line.total,
    name,
    kv: line.voltage_kv
  })
  return line.start
    ? `${text}, ${t('tower.counted-from', 'counted from {{start}}', { start: line.start })}.`
    : `${text}.`
}

/** A tower's details: its number on each line it carries. */
export function TowerNumbers({ feature }: { feature: MapGeoJSONFeature }) {
  const osmId = feature.layer.id === 'power_tower' ? Number(feature.properties['osm_id']) : NaN
  const lines = useLoaded(linesOfTower, Number.isNaN(osmId) ? NO_TOWER : osmId)
  if (!lines?.length) return null
  return (
    <div className="oim-tower-numbers">
      {lines.map((line, at) => (
        <p key={at}>{describeTower(line)}</p>
      ))}
    </div>
  )
}

/** Asked for what isn't a tower. */
const NO_TOWER = 0

async function linesOfTower(osmId: number): Promise<TowerLine[] | null> {
  if (osmId === NO_TOWER) return null
  try {
    const response = await fetch(`${BACKEND_BASE_URL}/grid/tower/${osmId}`)
    return response.ok ? ((await response.json()) as { lines: TowerLine[] }).lines : null
  } catch {
    // Out of reach: the tower without its numbers.
    return null
  }
}
