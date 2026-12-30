// Fork: what the map shows of My layers, and what may be changed now: the layers as they
// are (live), or at a moment (their items' own dates), editable but for the locked ones; or
// the past, read-only: a step of the history, a situation.
// Every "can I change this?" asks canEdit: a locked layer, or one shared with you
// (or with this computer) to view only, can't be changed.
import { type UserFeature, type UserLayer, isOpen, isViewOnly } from '../model/model.ts'
import { isThereAt } from '../model/period.ts'
import type { Situation } from './api.types.ts'

/** The layers as they were, as the map and the list show them. */
export interface Past {
  layers: Map<string, UserLayer>
  /** Hidden while looking at the past only: your live map keeps its own. */
  hidden: Set<string>
  /** The situation shown, if it's one. */
  situation: Situation | null
}

export class View {
  /** The moment the live layers are shown at: only what's there then (null: everything,
   * whatever its dates). */
  moment: number | null = null
  past: Past | null = null

  get live(): boolean {
    return !this.past
  }

  /** The moment of the items' own dates shown: yours, or the situation's. */
  private get momentShown(): number | null {
    if (!this.past) return this.moment
    const moment = this.past.situation?.moment
    return moment ? Date.parse(moment) : null
  }

  /** Whether an item is there at the moment shown. */
  isThere(feature: UserFeature): boolean {
    const moment = this.momentShown
    return moment === null || isThereAt(feature.properties, moment)
  }

  /** Its items may be changed now: live, not locked, not shared with you to view only. */
  canEdit(layer: UserLayer | null | undefined): boolean {
    return this.live && !!layer && isOpen(layer)
  }

  /** One item may be changed, moved or deleted now: its layer can be, and it isn't
   * locked itself. */
  canEditItem(layer: UserLayer | null | undefined, feature: UserFeature | null | undefined): boolean {
    return this.canEdit(layer) && !!feature && !feature.properties.locked
  }

  /** The layer itself (name, colour, folder) may be changed: as canEdit, locked or not. */
  canChangeLayer(layer: UserLayer | null | undefined): boolean {
    return this.live && !!layer && !isViewOnly(layer)
  }
}
