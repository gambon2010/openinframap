// Fork: where the map was last clicked. A clicked thing's details know the thing, not
// the place on it, which matters for one that goes on for miles (a contour, a road).
import type { Map } from 'maplibre-gl'
import type { Position } from 'geojson'

/** Follows a map's clicks: call the answer for the last one's place (null: none yet). */
export function followClicks(map: Pick<Map, 'on'>): () => Position | null {
  let place: Position | null = null
  map.on('click', (e) => (place = [e.lngLat.lng, e.lngLat.lat]))
  return () => place
}
