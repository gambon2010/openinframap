// Fork: what the backend knows of a place beyond its tile (web-backend place_facts.py):
// the tanks and silos inside a plant, the official registers' entries about it.
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { BACKEND_BASE_URL } from '../config.ts'

/** Tanks or silos of one kind and contents inside a plant. */
export interface Vessels {
  what: 'storage_tank' | 'silo'
  content: string | null
  count: number
}

/** A classified installation, as the register's own dot has it (its tile's properties). */
export type Installation = { name: string | null; aiot: string } & Record<string, string | number | null>

export interface PlaceFacts {
  vessels: Vessels[]
  installations: Installation[]
  /** For a tank that doesn't say what it holds: the classified site it may be on. */
  nearby: (Installation & { metres: number }) | null
}

/** Upstream's tile layers of the plants (schema/fork/site-plants.sql), by plant. */
const PLANT_OF_LAYER: { [tileLayer: string]: string } = {
  petroleum_site: 'petroleum_site',
  petroleum_facility: 'petroleum_site',
  power_plant: 'power_plant',
  power_plant_point: 'power_plant',
  wastewater_plant_polygon: 'wastewater_plant',
  wastewater_plant_point: 'wastewater_plant',
  water_treatment_plant_polygon: 'water_treatment_plant',
  water_treatment_plant_point: 'water_treatment_plant'
}

type Clicked = Pick<MapGeoJSONFeature, 'source' | 'sourceLayer' | 'properties' | 'id'>

/** "power_plant/123": how the backend knows a clicked place; null for anything else. */
export function placeOf(feature: Clicked): string | null {
  const { source, sourceLayer, properties, id } = feature
  if (source === 'depots') return `depot/${id}`
  if (source === 'sites') return properties.osm_id ? `${properties.kind}/${properties.osm_id}` : null
  const plant = PLANT_OF_LAYER[sourceLayer ?? '']
  return plant ? `${plant}/${properties.osm_id ?? id}` : null
}

/** The last place asked for: a card's rows, from several modules, ask once. */
let last: { place: string; facts: Promise<PlaceFacts | null> } | undefined

/** A place's facts (`placeOf`); null for none, or when the backend is out of reach. */
export function placeFacts(place: string | null): Promise<PlaceFacts | null> {
  if (place === null) return Promise.resolve(null)
  if (last?.place !== place) last = { place, facts: fetched(place) }
  return last.facts
}

async function fetched(place: string): Promise<PlaceFacts | null> {
  try {
    const response = await fetch(`${BACKEND_BASE_URL}/extra/place/${place}`)
    if (response.ok) return (await response.json()) as PlaceFacts
  } catch {
    // Out of reach: the card shows what the tile says; asked again the next time.
  }
  last = undefined
  return null
}
