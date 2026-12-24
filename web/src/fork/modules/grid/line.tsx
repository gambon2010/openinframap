// Fork: where a clicked power line goes. The backend (/grid/line/<osm_id>) follows
// the line through junctions (same voltage) up to the stations at its ends, so the
// whole line is highlighted and the details say which stations it connects.
import type { Feature } from 'geojson'
import { LngLatBounds, type Map, type MapGeoJSONFeature } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import { BACKEND_BASE_URL } from '../../config.ts'
import { leftColumn } from '../../ui/left-column.tsx'
import { useLoaded } from '../../ui/react/use-loaded.ts'
import type { LineResponse } from './line.types.ts'
import './line.css'

/** Where a clicked power line goes ("Connects A – B · 12.3 km"), the whole of it
 * highlighted; nothing for anything else, or when the backend can't be reached. */
export function LineConnects({ feature, map }: { feature: MapGeoJSONFeature; map: Map }) {
  const osmId = Number(feature.properties['osm_id'])
  const isLine = feature.layer.id.startsWith('power_line') && !Number.isNaN(osmId)
  const line = useLoaded(highlightedLine, isLine ? osmId : NO_LINE)
  if (!line) return null
  return (
    <div className="oim-line-connects">
      {lineText(line)}
      {!line.complete && <span> {t('line.incomplete', '(very long, shown in part)')}</span>}{' '}
      <button type="button" className="oim-line-show-all" onClick={() => showWholeLine(map, line)}>
        {t('line.show-all', 'Show whole line')}
      </button>
    </div>
  )
}

/** Asked for what isn't a power line. */
const NO_LINE = 0

/** The whole line of a power line's piece, highlighted on the map; null when something
 * else was selected meanwhile. */
async function highlightedLine(osmId: number): Promise<LineResponse | null> {
  if (osmId === NO_LINE) return null
  const stillWanted = leftColumn.highlight.begin()
  const line = await wholeLine(osmId)
  if (!line || !stillWanted()) return null
  leftColumn.highlight.setData(lineShapes(line))
  return line
}

async function wholeLine(osmId: number): Promise<LineResponse | null> {
  try {
    const response = await fetch(`${BACKEND_BASE_URL}/grid/line/${osmId}`)
    return response.ok ? ((await response.json()) as LineResponse) : null
  } catch {
    // Out of reach: the piece clicked stays highlighted.
    return null
  }
}

/** The line in its parts (each in its own shade), or in one. */
function lineShapes(line: LineResponse): Feature[] {
  if (!line.parts) return [{ type: 'Feature', geometry: line.geometry, properties: {} }]
  return line.parts.map((part) => ({
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: part.coordinates },
    properties: { vindex: part.index, vcount: part.count }
  }))
}

function lineText(line: LineResponse): string {
  const length = `${line.length_km.toLocaleString()} km`
  const stations = line.stations.map(stationName).join(' – ')
  return stations
    ? t('line.connects', 'Connects {{stations}} · {{length}}', { stations, length })
    : t('line.length', 'Highlighted: {{length}}', { length })
}

function stationName(station: LineResponse['stations'][number]): string {
  if (station.name) return station.name
  return station.kind === 'substation'
    ? t('line.unnamed-substation', 'Unnamed substation')
    : t('line.unnamed-plant', 'Unnamed power plant')
}

function showWholeLine(map: Map, line: LineResponse) {
  const bounds = new LngLatBounds()
  for (const point of line.geometry.coordinates.flat()) bounds.extend(point as [number, number])
  map.fitBounds(bounds, { padding: 80, maxZoom: 15 })
}
