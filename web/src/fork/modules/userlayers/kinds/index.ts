// Fork: the kinds of item My layers has (types.ts says what a kind defines).
import { FeatureProps } from '../model/model.ts'
import { copy } from './copy.tsx'
import { building } from './building.tsx'
import { drawing } from './drawing.tsx'
import { graphic } from './graphic.tsx'
import { image } from './image.tsx'
import { marker } from './marker.tsx'
import { measure } from './measure.tsx'
import { note } from './note.tsx'
import { radio } from './radio.tsx'
import { status } from './status.tsx'
import { symbol } from './symbol.tsx'
import { ItemKind } from './types.ts'

export const KINDS: ItemKind[] = [
  symbol,
  graphic,
  image,
  marker,
  drawing,
  building,
  measure,
  radio,
  copy,
  status,
  note
]

const BY_ID = new Map(KINDS.map((k) => [k.id as string, k]))

/** The kinds' ids ("symbol", "marker"...). */
export const KIND_IDS = KINDS.map((k) => k.id as string)

/** An item's kind (unknown ones, from a newer version: drawn as a drawing). */
export function kindOf(p: Pick<FeatureProps, 'kind'>): ItemKind {
  return BY_ID.get(p.kind) ?? drawing
}

/** The kind whose images have this prefix ("milsym" in "milsym:SFG..."). */
export function kindOfImage(prefix: string): ItemKind | undefined {
  return KINDS.find((k) => k.images?.prefix === prefix)
}

export type { ItemKind, Item, KindFilter } from './types.ts'
