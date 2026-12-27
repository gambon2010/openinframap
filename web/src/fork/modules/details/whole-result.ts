// Fork: a street, river, lake, forest or bridge picked in the search, asked for whole
// (core/whole-shape.ts) to be lit.
import type { SearchResult } from '../../../search/search.ts'
import { type WholeKind, wholeQuery } from '../../core/whole-shape.ts'

const WHOLE_KINDS: WholeKind[] = ['street', 'bridge', 'tunnel', 'waterway', 'water', 'nature']

/** The question for all of a result ('': it's a point, or has its own way to show). */
export function resultQuestion({ name, latitude, longitude, backend }: SearchResult): string {
  const kind = WHOLE_KINDS.find((one) => one === backend?.kind)
  // Without an extent it's a point (a cave, a spring).
  if (!kind || backend?.source !== 'osm' || !backend.extent) return ''
  return wholeQuery(kind, { name }, [longitude, latitude])
}
