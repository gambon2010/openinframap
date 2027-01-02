// Fork: the map's own shapes (GeoJSON: My layers, the selection, what's being drawn,
// highlights...) only in the tiles where they have something. MapLibre otherwise gives
// every such source all the tiles in view, even an empty one, and marks each tile's
// edges again whenever the next layer is another source's: with some fifteen empty
// sources, three quarters of all it asked of the graphics card (1,600 of 2,100 calls a
// picture), which halved Firefox's speed.
import type { GeoJSONSource, Map, MapSourceDataEvent, Source } from 'maplibre-gl'
import turfBbox from '@turf/bbox'
import { toRadians } from './geo.ts'

/** Shapes drawn a little past a tile's edge (a line's width) need the next tile too. */
const TILE_MARGIN = 0.25
/** Web Mercator's end: beyond, a latitude has no tile. */
const MAX_LATITUDE = 85.0511

interface Tile {
  z: number
  x: number
  y: number
}

/** West, south, east, north, each from 0 to 1 across the map (south is down). */
type WorldBox = [number, number, number, number]

/** Every GeoJSON source of the map, those added later too. */
export function onlyTilesWithData(map: Map) {
  map.on('sourcedata', ({ sourceId }: MapSourceDataEvent) => {
    const source = map.getSource<Source>(sourceId)
    if (source?.type === 'geojson' && !source.hasTile) limitToData(source as GeoJSONSource)
  })
}

function limitToData(source: GeoJSONSource & Pick<Source, 'hasTile'>) {
  let measured: unknown
  let box: WorldBox | null = null
  source.hasTile = ({ canonical }) => {
    const { data } = source.serialize()
    // An address: its content isn't known here.
    if (typeof data === 'string') return true
    if (data !== measured) {
      measured = data
      box = worldBox(data)
    }
    return box !== null && reaches(box, canonical)
  }
}

/** Where shapes are on the map; null if there are none. */
export function worldBox(data: GeoJSON.GeoJSON): WorldBox | null {
  const [west, south, east, north] = turfBbox(data)
  if (!Number.isFinite(west)) return null
  // Across the 180th meridian: on both sides of the map.
  const wraps = west < -180 || east > 180
  return [wraps ? 0 : across(west), down(south), wraps ? 1 : across(east), down(north)]
}

const across = (longitude: number) => (longitude + 180) / 360

function down(latitude: number): number {
  const shown = Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, latitude))
  return (1 - Math.asinh(Math.tan(toRadians(shown))) / Math.PI) / 2
}

/** Whether shapes reach a tile, or nearly. */
export function reaches([west, south, east, north]: WorldBox, { z, x, y }: Tile): boolean {
  const tiles = 2 ** z
  return (
    west * tiles <= x + 1 + TILE_MARGIN &&
    east * tiles >= x - TILE_MARGIN &&
    north * tiles <= y + 1 + TILE_MARGIN &&
    south * tiles >= y - TILE_MARGIN
  )
}
