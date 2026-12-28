// Fork: My layers' history, replayed (ui/timeline.ts shows it): every saved change, in
// order, from the backend's log (userdata.change), and the layers as they were after the
// first k of them.
import { type Piece, piecesOf, placesOf, savedTimes } from '../model/history.ts'
import type { Change, LayerAccess, SavedChange, UserFeature, UserLayer } from '../model/model.ts'
import { loadHistory } from './api.ts'
import { applyChange, cloneLayers } from './changes.ts'
import { findFeature } from './reconcile.ts'

type Layers = Map<string, UserLayer>

/** The layers are kept every so many changes, so a step replays no more than that. */
const KEEP_EVERY = 500

function asChange({ op, layer_id, feature_id, after, made_at }: SavedChange): Change {
  const data = op.startsWith('layer_')
    ? { name: after?.name, style: after?.style }
    : { geometry: after?.geometry, properties: after?.properties }
  return { op, layer_id, feature_id: feature_id ?? undefined, data: after ? data : undefined, made_at }
}

export class Playback {
  changes: SavedChange[] = []
  /** Pieces of work, and where each position is on the slider (model/history.ts). */
  pieces: Piece[] = []
  places: number[] = [0]
  /** When each change was saved. */
  times: number[] = []
  /** Your access to the layers there have been. */
  private access: Record<string, LayerAccess> = {}
  /** The layers after each KEEP_EVERY changes, as far as they've been replayed. */
  private kept: Layers[] = [new Map()]

  /** Fetches the history, or what's new of it. */
  async load() {
    const { changes, access } = await loadHistory(this.changes.at(-1)?.id ?? 0)
    this.access = access
    this.changes = [...this.changes, ...changes]
    this.pieces = piecesOf(this.changes)
    this.places = placesOf(this.changes)
    this.times = savedTimes(this.changes)
  }

  /** What you may see has changed: all of it is fetched again next time. */
  forget() {
    this.changes = []
    this.kept = [new Map()]
  }

  /** The layers after the first `position` changes (yours to change). */
  layersAt(position: number): Layers {
    const at = Math.floor(position / KEEP_EVERY)
    while (this.kept.length <= at) {
      const from = (this.kept.length - 1) * KEEP_EVERY
      this.kept.push(this.replayed(this.kept.at(-1)!, from, from + KEEP_EVERY))
    }
    const layers = this.replayed(this.kept[at], at * KEEP_EVERY, position)
    for (const layer of layers.values()) layer.access = this.access[layer.id]
    return layers
  }

  private replayed(before: Layers, from: number, to: number): Layers {
    const layers = cloneLayers(before)
    for (const saved of this.changes.slice(from, to)) applyChange(layers, asChange(saved))
    return layers
  }

  /** The items a piece of work changed, as it left them; those it deleted, as they were. */
  changedItems({ from, to }: Piece): UserFeature[] {
    const [before, after] = [this.layersAt(from), this.layersAt(to)]
    const items = new Map<string, UserFeature>()
    for (const { feature_id } of this.changes.slice(from, to)) {
      const found = feature_id && (findFeature(after, feature_id) ?? findFeature(before, feature_id))
      if (found) items.set(feature_id, found.feature)
    }
    return [...items.values()]
  }

  /** A layer as it was when last deleted. */
  asDeleted(layerId: string): UserLayer | undefined {
    const at = this.changes
      .map((change) => change.op === 'layer_delete' && change.layer_id === layerId)
      .lastIndexOf(true)
    return at < 0 ? undefined : this.layersAt(at).get(layerId)
  }
}
