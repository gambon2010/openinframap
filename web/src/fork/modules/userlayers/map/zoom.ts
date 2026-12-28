// Fork: moving the map to My layers' items (one picked in the list, a layer's).
import { LngLatBounds, type Map } from 'maplibre-gl'
import type { UserFeature } from '../model/model.ts'
import { positionsOf } from '../model/shapes.ts'

/** One point: at least this close. */
const POINT_ZOOM = 13
const MAX_ZOOM = 15
/** Following the history: no closer than this, unless the map already is. */
const FOLLOW_ZOOM = 12
/** Room around them (pixels). */
const PADDING = 80

/** Moves the map to show items (one point: centred on it, not too close). */
export function zoomToItems(map: Map, features: UserFeature[]) {
  const positions = features.flatMap((feature) => positionsOf(feature.geometry))
  if (!positions.length) return
  if (positions.length === 1) {
    map.easeTo({ center: positions[0], zoom: Math.max(map.getZoom(), POINT_ZOOM) })
    return
  }
  let [west, south, east, north] = [180, 90, -180, -90]
  for (const [lon, lat] of positions) {
    west = Math.min(west, lon)
    east = Math.max(east, lon)
    south = Math.min(south, lat)
    north = Math.max(north, lat)
  }
  const bounds: [[number, number], [number, number]] = [
    [west, south],
    [east, north]
  ]
  map.fitBounds(bounds, { padding: PADDING, maxZoom: MAX_ZOOM })
}

/** Moves the map to items only if some are out of view. */
export function followItems(map: Map, features: UserFeature[]) {
  const bounds = new LngLatBounds()
  for (const feature of features)
    for (const position of positionsOf(feature.geometry)) bounds.extend(position)
  if (bounds.isEmpty()) return
  const view = map.getBounds()
  if (view.contains(bounds.getNorthEast()) && view.contains(bounds.getSouthWest())) return
  map.fitBounds(bounds, { padding: PADDING, maxZoom: Math.max(map.getZoom(), FOLLOW_ZOOM) })
}
