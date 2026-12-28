// Fork: situations of My layers: named moments of the history, shown on the bar of the
// past (ui/timeline-bar.tsx). Pure.
import type { SavedChange } from './model.ts'
import type { Situation } from '../state/api.types.ts'

/** How many history steps a situation includes (its change and every earlier one). */
export function situationPosition(changes: SavedChange[], situation: Situation): number {
  return changes.filter((change) => change.id <= situation.change_id).length
}

/** The layers of that time a situation doesn't cover: hidden at first (one from before
 * situations had layers covers them all). */
export function notCovered(layerIds: Iterable<string>, { layers }: Situation): Set<string> {
  return new Set(layers ? [...layerIds].filter((id) => !layers.includes(id)) : [])
}

/** "30 Oct, 08:00". */
export function shortTime(time: string | number): string {
  return new Date(time).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  })
}

export function situationTime({ at, created_at }: Situation): string {
  return shortTime(at ?? created_at)
}
