// Fork: what the map shows of My layers, and what may be changed now.
//   live        the layers as they are, or at a moment (their items' own dates); editable,
//               except locked layers
//   situation   a saved situation (a past version), read-only
//   playback    a step of the history, read-only
// Every "can I change this?" asks canEdit: a locked layer, or one shared with you
// to view only (docs/plans/archive/sync.md), can't be changed.
import { UserFeature, UserLayer } from '../model/model.ts'
import { isThereAt } from '../model/period.ts'
import { Situation } from './api.types.ts'

type ViewMode = 'live' | 'situation' | 'playback'

export class View {
  /** The moment the live layers are shown at: only what's there then (null: everything,
   * whatever its dates). */
  moment: number | null = null
  mode: ViewMode = 'live'
  /** The situation shown, in situation mode. */
  situation: Situation | null = null
  /** A situation's layers, shown (read-only) in the list instead of the live ones. */
  past: Map<string, UserLayer> | null = null

  get live(): boolean {
    return this.mode === 'live'
  }

  /** Whether an item is there at the moment shown. */
  isThere(feature: UserFeature): boolean {
    return !this.live || this.moment === null || isThereAt(feature.properties, this.moment)
  }

  /** Its items may be changed now: live, not locked, not shared with you to view only. */
  canEdit(layer: UserLayer | null | undefined): boolean {
    return this.live && !!layer && !layer.style.locked && layer.access !== 'view'
  }

  /** One item may be changed, moved or deleted now: its layer can be, and it isn't
   * locked itself. */
  canEditItem(layer: UserLayer | null | undefined, feature: UserFeature | null | undefined): boolean {
    return this.canEdit(layer) && !!feature && !feature.properties.locked
  }

  /** The layer itself (name, colour, folder) may be changed: as canEdit, locked or not. */
  canChangeLayer(layer: UserLayer | null | undefined): boolean {
    return this.live && !!layer && layer.access !== 'view'
  }

  showSituation(situation: Situation, layers: Map<string, UserLayer>) {
    this.mode = 'situation'
    this.situation = situation
    this.past = layers
  }

  showPlayback() {
    this.mode = 'playback'
    this.situation = null
    this.past = null
  }

  goLive() {
    this.mode = 'live'
    this.situation = null
    this.past = null
  }
}
