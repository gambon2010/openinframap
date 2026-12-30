// Fork: a clicked street, road or railway taken whole (docs/plans/archive/whole-features.md):
// lit along all its length, which its details give. A street by its name, where it was
// clicked; a motorway or trunk road, and a road without a name, by its number; a
// railway by its line's code. One with neither stays the piece clicked.
import { useMemo } from 'react'
import type { Map, MapGeoJSONFeature } from 'maplibre-gl'
import type { LineString, Position } from 'geojson'
import { t } from '../../core/i18n.ts'
import { formatDistance } from '../../core/earth.ts'
import { linePieces, nearestPiece, placeOn } from '../../core/join-lines.ts'
import { followClicks } from '../../core/last-click.ts'
import { wholeQuery, wholeShape } from '../../core/whole-shape.ts'
import { DetailsLine, addDetailsExtra } from '../../ui/details.tsx'
import { addWholeShape } from '../../ui/highlight.ts'
import { useLoaded } from '../../ui/react/use-loaded.ts'
import { ROADS_PREFIX } from './layers.ts'
import { RAILWAYS_PREFIX, SMALL_PREFIX } from './rail-layers.ts'

type Clicked = Pick<MapGeoJSONFeature, 'geometry' | 'layer' | 'properties'>

/** The roads people know by their number, though they have a name too ("A 35, Autoroute
 * des Cigognes"). */
const KNOWN_BY_NUMBER = ['motorway', 'trunk']

/** A road's number as the tiles give it: its first ("A 35;E 25"), else its sign's; none
 * for a slip road (its number is the road's it leads to). */
function numberOf(p: Clicked['properties']): string {
  if (String(p['kind_detail'] ?? '').endsWith('_link')) return ''
  return String(p['ref'] ?? p['shield_text'] ?? '').split(';')[0]
}

/** What to ask the backend for all of a clicked feature ('': there's nothing to). */
export function questionFor(feature: Clicked, click: Position | null): string {
  const p = feature.properties
  const at = placeOn(linePieces([feature.geometry]), click)
  if (!at) return ''
  const name = String(p['name'] ?? '')
  const number = numberOf(p)
  if ([RAILWAYS_PREFIX, SMALL_PREFIX].some((prefix) => feature.layer.id.startsWith(prefix)))
    return name || number ? wholeQuery('railway', { name, ref: number }, at) : ''
  if (!feature.layer.id.startsWith(ROADS_PREFIX)) return ''
  const byNumber = number && (!name || KNOWN_BY_NUMBER.includes(String(p['kind_detail'])))
  if (byNumber) return wholeQuery('road', { ref: number }, at)
  return name ? wholeQuery('street', { name }, at) : ''
}

/** The one line clicked, of a feature the backend has no whole of: a tile keeps every
 * path without a name as one feature, and all of them lit up. */
export function clickedLine(feature: Clicked, click: Position | null): LineString | null {
  const line = click && nearestPiece(click, linePieces([feature.geometry]), Infinity)
  return line ? { type: 'LineString', coordinates: line.points } : null
}

/** Whole streets, roads and railways: lit, and their length in their details. */
export function selectWholeRoads(map: Map) {
  const lastClick = followClicks(map)
  const load = async (feature: MapGeoJSONFeature) => {
    const click = lastClick()
    const whole = await wholeShape(questionFor(feature, click))
    return whole?.geometry ?? clickedLine(feature, click)
  }
  addWholeShape(ROADS_PREFIX, load)
  addWholeShape(RAILWAYS_PREFIX, load)
  addWholeShape(SMALL_PREFIX, load)

  addDetailsExtra('row', function LengthRow({ feature }) {
    const question = useMemo(() => questionFor(feature, lastClick()), [feature])
    const whole = useLoaded(wholeShape, question)
    if (!whole?.length) return null
    return <DetailsLine label={t('roads.length', 'Length')} value={formatDistance(whole.length)} />
  })
}
