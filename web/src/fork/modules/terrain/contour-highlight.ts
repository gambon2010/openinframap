// Fork: a clicked contour line highlighted as far as the map shows it, and further as
// the map moves (docs/plans/archive/whole-features.md). Its tiles cut it into pieces
// without an id: they're joined again where they touch (core/join-lines.ts), from the
// one clicked. Not followed to its end: in the hills one line winds round everything
// (over 1,100 km near Sierentz).
import type { GeoJSONFeature, Map, MapGeoJSONFeature } from 'maplibre-gl'
import type { Feature, Position } from 'geojson'
import { type LinePiece, joined, linePieces, nearestOnPiece, nearestPiece } from '../../core/join-lines.ts'
import { followClicks } from '../../core/last-click.ts'
import { clamp } from '../../core/math.ts'
import { onFeatureShown } from '../../ui/details.tsx'
import { leftColumn } from '../../ui/left-column.tsx'
import {
  CONTOURS_MAX_ZOOM,
  CONTOURS_MIN_ZOOM,
  CONTOURS_SOURCE,
  CONTOURS_SOURCE_LAYER
} from './terrain.constants.ts'

/** The tiles' units across (contours.py's EXTENT). */
const TILE_UNITS = 4096
/** How far apart two tiles' pieces of one line may be (tile units: under a pixel). */
const GAP_UNITS = 6
/** How far a line may move from one zoom's tiles to the next's (tile units: 32 pixels):
 * each zoom's are drawn from heights of its own detail. */
const MOVED_UNITS = 256

/** The line followed: its height, a place on it, and what's lit of it, from the tiles of
 * one zoom. */
export interface FollowedLine {
  height: number
  place: Position
  tileZoom: number
  lit: LinePiece[]
}

const unitsToDegrees = (units: number, tileZoom: number) => (units * 360) / 2 ** tileZoom / TILE_UNITS

/** The line further, with the pieces of its height now loaded: from what was lit, or,
 * with another zoom's tiles (or nothing lit), from the piece at its place. */
export function followed(line: FollowedLine, loaded: LinePiece[], tileZoom: number): FollowedLine {
  let start = line.lit
  if (tileZoom !== line.tileZoom || !start.length) {
    const reach = unitsToDegrees(MOVED_UNITS, Math.min(tileZoom, line.tileZoom))
    const first = nearestPiece(line.place, loaded, reach)
    start = first ? [first] : []
  }
  return { ...line, tileZoom, lit: joined(start, loaded, unitsToDegrees(GAP_UNITS, tileZoom)) }
}

/** The place on what's lit nearest the middle of the map: where the line is found again
 * at the next zoom (its first place may be off the screen by then). */
export function placeNear(middle: Position, line: FollowedLine): Position {
  let best = { place: line.place, away: Infinity }
  for (const piece of line.lit) {
    const near = nearestOnPiece(middle, piece)
    if (near.away < best.away) best = near
  }
  return best.place
}

/** MapLibre takes vector tiles by the map's zoom rounded (core/tile-zooms.ts). */
const tileZoomOf = (map: Map) => clamp(Math.round(map.getZoom()), CONTOURS_MIN_ZOOM, CONTOURS_MAX_ZOOM)

function piecesAt(map: Map, height: number): LinePiece[] {
  const features: GeoJSONFeature[] = map.querySourceFeatures(CONTOURS_SOURCE, {
    sourceLayer: CONTOURS_SOURCE_LAYER,
    filter: ['==', ['get', 'ele'], height]
  })
  return linePieces(features.map((feature) => feature.geometry))
}

const asFeature = ({ points }: LinePiece): Feature => ({
  type: 'Feature',
  geometry: { type: 'LineString', coordinates: points },
  properties: {}
})

/** A clicked contour line lit as far as it shows, until the details close or something
 * else is picked. */
export function highlightWholeContours(map: Map) {
  const highlight = leftColumn.highlight
  const lastClick = followClicks(map)
  let line: FollowedLine | null = null
  let stillWanted = () => false

  const follow = () => {
    if (!line || !stillWanted()) return
    const { lng, lat } = map.getCenter()
    line = followed(line, piecesAt(map, line.height), tileZoomOf(map))
    line = { ...line, place: placeNear([lng, lat], line) }
    highlight.setData(line.lit.map(asFeature))
  }

  onFeatureShown((feature: MapGeoJSONFeature) => {
    if (feature.source !== CONTOURS_SOURCE) return
    const clicked = linePieces([feature.geometry])
    const place = lastClick() ?? clicked[0]?.points[0]
    const first = place && nearestPiece(place, clicked, Infinity)
    if (!first) return
    stillWanted = highlight.begin()
    line = { height: Number(feature.properties['ele']), place, tileZoom: tileZoomOf(map), lit: [first] }
    follow()
  })
  highlight.onClear(() => (line = null))
  map.on('idle', follow)
}
