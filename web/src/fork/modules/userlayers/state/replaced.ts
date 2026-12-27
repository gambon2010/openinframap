// Fork: knowing that someone replaced what you had just changed
// (docs/plans/archive/live-sync.md): the last one sent wins, and the other is told, with a
// way to put theirs back. Items only: a layer's name or colour is seen in the list.
import type { UserFeature, UserLayer } from '../model/model.ts'
import type { Step } from './changes.ts'
import { type FeatureState, featureFields, featureFromFields } from './merge.ts'
import { type Conflict, findFeature } from './reconcile.ts'
import { same } from './same.ts'
import { AT_ONCE_MS } from './settle.ts'
import type { Saved } from './transport.ts'

export interface Notice {
  /** Your version of it. */
  mine: FeatureState
  /** The fields they replaced; none: they deleted it. */
  fields: string[]
  /** Who (if known). */
  by: string | null
}

/** An item you just changed: as you left it, the fields you changed. */
interface Recent {
  mine: FeatureState
  fields: string[]
  at: number
}

type Signed = UserFeature & { updated_by?: string | null }

function changedFields(before: UserFeature | null, mine: FeatureState): string[] {
  const after = featureFields(mine)
  if (!before) return Object.keys(after)
  const earlier = featureFields({ layerId: mine.layerId, feature: before })
  return [...new Set([...Object.keys(earlier), ...Object.keys(after)])].filter(
    (field) => !same(earlier[field], after[field])
  )
}

export class Replaced {
  /** What to tell, the latest last. */
  notices: Notice[] = []
  private recent = new Map<string, Recent>()

  /** You just did this. */
  did(step: Step, now = Date.now()) {
    const touched = [...step.features.values()]
    // Deleted by you (or moved out of a layer: into another, next).
    for (const { featureId, after } of touched) if (!after) this.recent.delete(featureId)
    for (const { layerId, featureId, before, after } of touched) {
      if (!after) continue
      const mine = { layerId, feature: after }
      const earlier = this.recent.get(featureId)?.fields ?? []
      const fields = [...new Set([...earlier, ...changedFields(before, mine)])]
      this.recent.set(featureId, { mine, fields, at: now })
    }
  }

  /** You undid or did again something: what you'd left isn't what you want now. */
  forget() {
    this.recent.clear()
  }

  /** The server's layers have come: what of yours did someone replace? Not what you're
   * still sending (`waiting`: the items' ids). */
  compare({ layers, deletedBy }: Saved, waiting: Set<string>, now = Date.now()) {
    for (const [id, { mine, fields, at }] of this.recent) {
      if (now - at > AT_ONCE_MS) {
        this.recent.delete(id)
        continue
      }
      if (waiting.has(id)) continue
      const theirs = findFeature(layers, id)
      const [current, wanted] = [theirs ? featureFields(theirs) : {}, featureFields(mine)]
      const replaced = theirs ? fields.filter((field) => !same(current[field], wanted[field])) : []
      if (theirs && !replaced.length) continue
      this.recent.delete(id)
      // Gone with its layer (deleted, not shared any more): the list shows that.
      if (!theirs && !layers.has(mine.layerId)) continue
      const by = theirs ? (theirs.feature as Signed).updated_by : deletedBy.get(id)
      this.notices.push({ mine, fields: replaced, by: by ?? null })
    }
  }

  /** They deleted what you were changing. */
  deleted(conflicts: Conflict[], { layers, deletedBy }: Saved) {
    for (const { key, mine } of conflicts) {
      if (!key.startsWith('feature:') || !mine) continue
      const state = mine as FeatureState
      const { id } = state.feature
      this.recent.delete(id)
      if (!layers.has(state.layerId)) continue
      this.notices.push({ mine: state, fields: [], by: deletedBy.get(id) ?? null })
    }
  }
}

/** The item with what you had put back into it: your fields, or all of it if deleted. */
export function putBack({ mine, fields }: Notice, layers: Map<string, UserLayer>): FeatureState {
  const now = findFeature(layers, mine.feature.id)
  if (!now) return mine
  const wanted = featureFields(mine)
  const yours = Object.fromEntries(fields.map((field) => [field, wanted[field]]))
  return featureFromFields(mine.feature.id, { ...featureFields(now), ...yours })
}
