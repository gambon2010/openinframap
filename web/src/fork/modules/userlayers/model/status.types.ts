// Fork: a status on a map feature (status.ts), as its item keeps it.

export type StatusState = 'working' | 'threatened' | 'damaged' | 'destroyed'

/** Which map feature a status or a note is about: its tile layer, and its lasting number or,
 * without one, its place (longitude, latitude). */
export interface FeatureSubject {
  layer: string
  id?: number
  at?: [number, number]
}

/** A power line a pylon carries, whole: the OpenStreetMap ways it's made of, its shape. */
export interface CarriedLine {
  ways: number[]
  geometry: GeoJSON.MultiLineString
}

export interface FeatureStatus {
  state: StatusState
  /** A report nobody has checked. */
  unconfirmed?: boolean
  /** When it was seen (ISO 8601). */
  seen_at: string
  about: FeatureSubject
  /** A pylon's: the lines it carries, shown as affected (they have no status of their
   * own: a line is kilometres long, the pylon says where). */
  lines?: CarriedLine[]
}
