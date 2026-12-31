// Fork: "My layers" data, as the backend stores it (web-backend/src/fork/userdata.py).
import type { RadioSettings } from '../radio/settings.ts'
import type { FeatureStatus, FeatureSubject } from './status.types.ts'

/** What a feature in a user layer is. Copies of map features keep their original
 * properties too, so they're drawn like the original. */
export interface FeatureProps {
  kind:
    | 'symbol'
    | 'graphic'
    | 'image'
    | 'marker'
    | 'drawing'
    | 'building'
    | 'copy'
    | 'measure'
    | 'radio'
    | 'status'
    | 'note'
  name?: string
  /** symbol, graphic: its MIL-STD-2525C code (symbols drawn by @syncpoint/signs,
   * graphics by the C5ISR renderer from the control points in the geometry). */
  sidc?: string
  /** symbol, graphic: descriptive fields, keyed by modifier letter (fields.ts). */
  modifiers?: Record<string, string>
  /** graphic: an arrow, drawn as a path from tail to tip (graphics.ts axisControlPoints). */
  axis?: boolean
  /** graphic, arrows: the width in metres (set by the size handle). */
  axisWidth?: number
  /** Free notes (not drawn). */
  notes?: string
  /** image: its id (GET /userdata/images/{id}). */
  image?: string
  /** symbol, image, marker: size factor (1 = normal). */
  size?: number
  /** drawing, marker: colour and line width. */
  color?: string
  width?: number
  /** measure: a distance (a line), an area (a polygon) or range rings (a point). */
  measure?: 'distance' | 'area' | 'rings' | 'sight'
  /** measure, rings: their radii in metres. */
  radii?: number[]
  /** radio: its settings; measure, sight: the radio at the observer's end, if any. */
  radio?: Partial<RadioSettings>
  /** When it's there (ISO 8601, any item): model/period.ts. */
  valid_from?: string
  valid_to?: string
  /** It can't be changed, moved or deleted until unlocked (any item). */
  locked?: boolean
  /** copy: the map layer it was copied from. */
  copy?: { source: string; sourceLayer: string; layer: string }
  /** building: its floor plan as copied (web-backend /indoor/building/{id}/plan), kept
   * with it: shown floor by floor from its card (map/floors.ts). */
  floors?: CopiedFloors
  /** status: what's said of a map feature (model/status.ts); its note is in `notes`. */
  status?: FeatureStatus
  /** note: the map feature it's on (model/notes.ts); its words are in `notes`. */
  about?: FeatureSubject
  [key: string]: unknown
}

/** A copied building's floors, and its plan's pieces (each with its kind, name, ref and
 * the floors it spans: level_low to level_high). */
export interface CopiedFloors {
  levels: number[]
  pieces: GeoJSON.FeatureCollection
}

export interface UserFeature {
  type: 'Feature'
  id: string
  geometry: GeoJSON.Geometry
  properties: FeatureProps
}

export interface UserLayer {
  id: string
  name: string
  /** locked: its items can't be changed or moved; symbolScale: its symbols drawn to
   * scale, as their size says at this map scale (1:n, map/scale.ts). */
  style: { locked?: boolean; symbolScale?: number }
  features: Map<string, UserFeature>
  /** Your access (docs/plans/archive/sync.md): its owner (one you just made: none said),
   * shared with you to modify, or to view (read-only). */
  access?: LayerAccess
  /** From another computer, kept up to date from there: which, and whether it only lets
   * this one see it. */
  received?: { computer: string; read_only: boolean } | null
  /** Its owner's name, for a layer shared with you. */
  owner?: string | null
  /** As saved on the server: its version, who saved it last and when (merge.ts). */
  version?: number
  updated_by?: string | null
  updated_at?: string
}

export type LayerAccess = 'owner' | 'modify' | 'view'

/** Whether you own a layer: may lock, share or delete it. */
export function isOwner(layer: Pick<UserLayer, 'access'>): boolean {
  return layer.access === undefined || layer.access === 'owner'
}

/** Whether it was shared to view only, with you or with this computer (its owner too). */
export function isViewOnly(layer: Pick<UserLayer, 'access' | 'received'>): boolean {
  return layer.access === 'view' || Boolean(layer.received?.read_only)
}

/** Whether its items may be changed: not locked, not shared to view only. */
export function isOpen(layer: Pick<UserLayer, 'style' | 'access' | 'received'>): boolean {
  return !layer.style.locked && !isViewOnly(layer)
}

export type ChangeOp =
  'layer_create' | 'layer_update' | 'layer_delete' | 'feature_create' | 'feature_update' | 'feature_delete'

/** One change, as kept until sent and as sent. */
export interface Change {
  op: ChangeOp
  layer_id: string
  feature_id?: string
  /** layer: {name, style}; feature: {geometry, properties} (whole, not a diff). */
  data?: { name?: string; style?: UserLayer['style']; geometry?: GeoJSON.Geometry; properties?: FeatureProps }
  /** When it was done, in the browser (ISO 8601). */
  made_at: string
  /** Changes made by one action share it (e.g. moving an item: out of one layer,
   * into another), so undo takes them back together. Not used by the backend. */
  batch?: string
}

/** What a saved change left (web-backend userdata/changes.py): a layer's name and style,
 * or an item's geometry and properties. */
export type SavedState = Partial<Pick<UserLayer, 'name' | 'style'>> &
  Partial<Pick<UserFeature, 'geometry' | 'properties'>>

/** A saved change, as GET /userdata/history returns it (after = state after it: none
 * for a deletion). */
export interface SavedChange {
  id: number
  saved_at: string
  author: string | null
  op: ChangeOp
  layer_id: string
  feature_id: string | null
  after: SavedState | null
  made_at: string
}

export function uuid(): string {
  return crypto.randomUUID()
}

/** The colour of what has no colour of its own: drawings, markers, measurements, graphics. */
export const DEFAULT_COLOR = '#000000'
