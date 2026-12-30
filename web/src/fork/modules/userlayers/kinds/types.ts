// Fork: what a kind of My layers item is (kinds/index.ts lists them). Each kind
// says how it's named, drawn and edited; the rest of My layers asks it rather than
// testing `kind === ...`. To add a kind: a file here, a line in KINDS, its name in
// FeatureProps' `kind` (model/model.ts), and a way to make it (a tool in
// ui/toolbar.tsx, or a file import: io/formats.ts reads the kind back by itself).
import type { ReactNode } from 'react'
import type { FeatureProps, UserFeature } from '../model/model.ts'

/** The list's filter chips a kind can answer (the others are about symbol codes). */
export type KindFilter = 'units' | 'graphics' | 'pictures'

/** An image for the map, and its resolution. */
interface IconImage {
  data: ImageData | HTMLImageElement
  pixelRatio: number
}

export type Item = Pick<UserFeature, 'geometry' | 'properties'>

export interface ItemKind {
  id: FeatureProps['kind']
  /** In messages and the history: "symbol", "line", "copy of Power lines". */
  noun(item: Item): string
  /** In the list and on the card: what it is ("Infantry", "Marker"). */
  what(item: Item): string
  /** Has a MIL-STD-2525C code (sidc): its fields, identity, echelon on the card. */
  military?: boolean
  /** How the map draws it: points as its icon and lines and areas in its colour
   * (standard), by the tactical graphics renderer (graphic), or as a clone of the
   * map's own layers (copy), or as a measurement with its labels and marks
   * (measure/features.ts), or by the status or note layers (map/status-layers.ts, note-layers.ts). */
  drawn: 'standard' | 'graphic' | 'copy' | 'measure' | 'status' | 'note'
  /** Points: the name of the image they're drawn with ("<prefix>:<value>"). */
  icon?(p: FeatureProps): string | null
  /** The images named by icon(): their prefix, and how one is drawn. */
  images?: { prefix: string; make(value: string): Promise<IconImage> }
  /** A small picture for the list. */
  thumbnail(item: Item): ReactNode
  /** As a point: a size (the slider, the resize handle on the map). */
  sized?: boolean
  /** Its own colour can be set (a line of sight's colours say what's seen: none). */
  coloured?(properties: FeatureProps): boolean
  /** As a line or area: its line width can be set. */
  lineWidth?: boolean
  /** It can be dragged or reshaped on the map (default yes); if not, no handles. */
  movable?: boolean
  /** One of it is enough: no duplicating or copying it (a status, a note: one per feature). */
  single?: boolean
  /** Only its points can be dragged, not the whole item (a line of sight: it's
   * placed by where one stands and what one looks at). */
  pointsOnly?(item: Item): boolean
  /** The filter chips it's under. */
  filters?(p: FeatureProps): KindFilter[]
  /** More on its card, after its name and after its form (ui/editor/):
   * update changes its properties, setGeometry its shape (each one change, undoable). */
  card?(
    item: UserFeature,
    update: (changes: Partial<FeatureProps>) => void,
    setGeometry: (geometry: GeoJSON.Geometry) => void
  ): ReactNode
}
