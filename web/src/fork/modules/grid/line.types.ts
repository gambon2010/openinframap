// Fork: where a clicked power line goes (line.tsx): its types.
import type { MultiLineString } from 'geojson'

type Station = {
  kind: 'substation' | 'plant'
  osm_id: number
  name?: string | null
}

export type LineResponse = {
  /** Each way, with which of its voltages is this line's (drawn side by side). */
  parts?: { coordinates: number[][]; index: number; count: number }[]
  stations: Station[]
  length_km: number
  voltages_kv: number[]
  complete: boolean
  geometry: MultiLineString
}
