// Fork: the map's own features that My layers can work on (copied: tools/copy.ts;
// given a status or a note: ui/status-details.tsx): which ones, and their whole shape.
import type { Map, MapGeoJSONFeature } from 'maplibre-gl'
import { BACKEND_BASE_URL, EXTRA_LINES_TILES, OIM_TILES } from '../../../config.ts'
import { INTERIOR_PREFIX, exactOutline, isBuildingLayer } from '../../../core/buildings.ts'
import { OWN_SITE, ownSiteNumber, sourceGeometry } from '../../../core/map-data.ts'
import { numberedSubject, subjectAt } from '../model/status.ts'
import type { CarriedLine, FeatureSubject } from '../model/status.types.ts'

// Signs of something else, which is the thing: a pylon's number, written beside it; a
// shop's or a service's, in its building.
const SIGN_LAYERS = new Set(['tower_number', 'shop'])

/** Whether a map feature can be copied into a layer: a building, or infrastructure
 * (its source's tiles the tile server's, Tegola, or Agence ORE's lines'). */
export function canCopy(map: Map, feature: MapGeoJSONFeature): boolean {
  // Interiors (rooms, underground places) aren't infrastructure, nor a building.
  if (feature.layer.id.startsWith(INTERIOR_PREFIX)) return false
  if (SIGN_LAYERS.has(feature.sourceLayer ?? '')) return false
  if (isBuildingLayer(feature.layer.id)) return true
  const spec = map.getStyle()?.sources?.[feature.source]
  const tiles = spec && 'tiles' in spec ? (spec.tiles ?? []) : []
  return tiles.some((url) => url.startsWith(OIM_TILES) || url === EXTRA_LINES_TILES)
}

// Pylons: points, and portals (drawn as short lines).
const TOWER_LAYER = 'power_tower'
const PORTAL_LAYER = 'power_portal_way'

/** Whether a map feature can have a status: what can be copied, but lines. One is
 * kilometres long, so its status wouldn't say where: its pylons have them. */
export function canHaveStatus(map: Map, feature: MapGeoJSONFeature): boolean {
  const isLine = feature.geometry.type.endsWith('LineString') && feature.sourceLayer !== PORTAL_LAYER
  return canCopy(map, feature) && !isLine
}

/** What's known of a pylon beside its tiles: the number the map writes by it, the power
 * lines it carries, whole. */
interface Pylon {
  number: string | null
  lines: CarriedLine[]
}

/** A pylon's number and lines (undefined: not a pylon, or the backend is out of reach). */
export async function pylonOf(feature: MapGeoJSONFeature): Promise<Pylon | undefined> {
  if (feature.sourceLayer !== TOWER_LAYER && feature.sourceLayer !== PORTAL_LAYER) return undefined
  try {
    const response = await fetch(`${BACKEND_BASE_URL}/grid/tower/${tileNumber(feature)}/lines`)
    return response.ok ? ((await response.json()) as Pylon) : undefined
  } catch {
    // Out of reach: the pylon has its status, its lines aren't shown as affected.
    return undefined
  }
}

/** Its number in its tiles (OpenStreetMap's, else the table's). */
export function tileNumber(feature: MapGeoJSONFeature): number {
  return Number(feature.properties.osm_id ?? feature.properties.id)
}

/** What a status or a note on this map feature is about; null when it can't have one, or its
 * exact place, needed to know it again, can't be had (the backend out of reach). */
export async function featureSubject(map: Map, feature: MapGeoJSONFeature): Promise<FeatureSubject | null> {
  if (!canHaveStatus(map, feature)) return null
  const numbered = numberedSubject(feature)
  if (numbered) return numbered
  const tileLayer = feature.sourceLayer
  const exact = tileLayer && (await sourceGeometry(tileLayer, tileNumber(feature), feature.geometry))
  return exact && exact.type === 'Point' ? subjectAt(tileLayer, exact.coordinates) : null
}

/** A map feature's whole shape (an icon's area too), else what's on screen. */
export async function wholeShape(map: Map, feature: MapGeoJSONFeature): Promise<GeoJSON.Geometry> {
  if (isBuildingLayer(feature.layer.id)) return (await exactOutline(map, feature)) ?? feature.geometry
  const ownNumber = ownSiteNumber(feature)
  if (ownNumber !== null)
    return (await sourceGeometry(OWN_SITE, ownNumber, feature.geometry)) ?? feature.geometry
  const id = tileNumber(feature)
  if (!feature.sourceLayer || !Number.isFinite(id)) return feature.geometry
  return (await sourceGeometry(feature.sourceLayer, id, feature.geometry)) ?? feature.geometry
}
