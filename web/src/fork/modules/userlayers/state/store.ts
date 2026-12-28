// Fork: "My layers" state: the changes you can make, each shown at once and sent
// (synced.ts, sender.ts). The backend logs each one, which is the history that can be
// played back (playback.ts). Undo and redo: undo.ts; the changes themselves: changes.ts.
import { Change, FeatureProps, UserFeature, UserLayer, uuid } from '../model/model.ts'
import { changesNothing, sameItem } from './changes.ts'
import { mergeFeature } from './merge.ts'
import { PersonalSettings } from './personal.ts'
import type { Edit } from './put-back.ts'
import { type Notice, putBack } from './replaced.ts'
import { SyncedLayers } from './synced.ts'
import { View } from './view.ts'

type ItemContent = Pick<UserFeature, 'geometry' | 'properties'>
type InLayer<T> = { layerId: string; feature: T }

/** What a change keeps of an item. */
const contentOf = ({ geometry, properties }: UserFeature): ItemContent => ({ geometry, properties })

export class Store extends SyncedLayers {
  /** What the map shows (live or a past version) and what may be changed. */
  readonly view = new View()
  /** Your own folders, hidden layers... (personal.ts): not changes, never shared. */
  readonly personal = new PersonalSettings()
  hidden = new Set<string>(this.personal.data.hidden)

  /** The layer new items go into: yours (personal.ts), else the first there is. */
  get activeLayer(): string | null {
    const chosen = this.personal.data.active
    if (chosen && this.layers.has(chosen)) return chosen
    return this.layers.keys().next().value ?? null
  }

  set activeLayer(id: string | null) {
    this.personal.setActive(id)
  }

  constructor() {
    super()
    // Your settings from the server (another computer may have changed them).
    this.personal.onChange(() => {
      this.hidden = new Set(this.personal.data.hidden)
      this.notify()
    })
    // Your measuring preferences follow your account (personal.ts).
    this.personal.keepMeasurePrefs()
  }

  createLayer(name: string, folder?: string): string {
    const id = uuid()
    if (folder) this.personal.setFolder(id, folder)
    this.activeLayer = id
    this.commit([this.change('layer_create', id, undefined, { name, style: {} })])
    return id
  }

  updateLayer(id: string, changes: { name?: string; style?: UserLayer['style'] }) {
    const current = this.layers.get(id)
    if (current && changesNothing(current, changes)) return
    this.commit([this.change('layer_update', id, undefined, changes)])
  }

  deleteLayer(id: string) {
    this.commit([this.change('layer_delete', id)])
  }

  /** A new layer with items (an imported file): one step, undone at once. */
  importLayer(name: string, items: ItemContent[]): string {
    const id = uuid()
    this.activeLayer = id
    this.commit([
      this.change('layer_create', id, undefined, { name, style: {} }),
      ...items.map(({ geometry, properties }) =>
        this.change('feature_create', id, uuid(), { geometry, properties })
      )
    ])
    return id
  }

  addFeature(layerId: string, geometry: GeoJSON.Geometry, properties: FeatureProps): string {
    const id = uuid()
    this.commit([this.change('feature_create', layerId, id, { geometry, properties })])
    return id
  }

  private updating({ layerId, feature }: InLayer<UserFeature>): Change {
    return this.change('feature_update', layerId, feature.id, contentOf(feature))
  }

  updateFeature(layerId: string, feature: UserFeature) {
    // Nothing different (the same value picked or typed again): no change.
    const current = this.layers.get(layerId)?.features.get(feature.id)
    if (current && sameItem(current, feature)) return
    this.commit([this.updating({ layerId, feature })])
  }

  /** An item changed from how it was (`from`: when a drag began) to how it is: only what
   * changed, put into how it is now (someone may have renamed it meanwhile). */
  updateFrom(from: UserFeature, feature: UserFeature) {
    const layer = this.layerOf(feature.id)
    const current = layer?.features.get(feature.id)
    if (!layer || !current) return
    const at = (each: UserFeature) => ({ layerId: layer.id, feature: each })
    const { merged } = mergeFeature(feature.id, at(from), at(feature), at(current))
    if (merged) this.updateFeature(layer.id, merged.feature)
  }

  /** Change several features at once, and add others: one undo step. */
  updateFeatures(changed: InLayer<UserFeature>[], added: InLayer<ItemContent>[] = []) {
    this.commit([
      ...changed.map((item) => this.updating(item)),
      ...added.map(({ layerId, feature }) => this.change('feature_create', layerId, uuid(), feature))
    ])
  }

  /** Delete several features at once: one undo step. */
  deleteFeatures(ids: string[]) {
    this.commit(
      ids.flatMap((id) => {
        const layer = this.layerOf(id)
        return layer ? [this.change('feature_delete', layer.id, id)] : []
      })
    )
  }

  /** Move several features to a layer at once: one undo step. */
  moveFeatures(ids: string[], toLayerId: string) {
    this.commit(ids.flatMap((id) => this.moving(id, toLayerId)))
  }

  /** Two changes: out of one layer, into the other. */
  private moving(featureId: string, toLayerId: string): Change[] {
    const from = this.layerOf(featureId)
    const feature = from?.features.get(featureId)
    if (!from || !feature || from.id === toLayerId || !this.layers.has(toLayerId)) return []
    return [
      this.change('feature_delete', from.id, featureId),
      this.change('feature_create', toLayerId, featureId, contentOf(feature))
    ]
  }

  /** Put yours back over what someone replaced or deleted (as long as its layer is there). */
  putBack(notice: Notice) {
    const { layerId, feature } = putBack(notice, this.layers)
    if (!this.layers.has(layerId)) return
    if (this.layerOf(feature.id)) this.updateFeature(layerId, feature)
    else this.commit([this.change('feature_create', layerId, feature.id, contentOf(feature))])
  }

  /** Which layer a feature is in. */
  layerOf(featureId: string): UserLayer | undefined {
    for (const layer of this.layers.values()) if (layer.features.has(featureId)) return layer
    return undefined
  }

  /** What the map and the list show: the layers as they are, or the past's. */
  get shown(): { layers: Map<string, UserLayer>; hidden: Set<string> } {
    return this.view.past ?? this
  }

  /** Off the map or on it; in the past, for that look only. */
  setHidden(layerId: string, hidden: boolean) {
    const { past } = this.view
    const inView = past?.hidden ?? this.hidden
    if (hidden) inView.add(layerId)
    else inView.delete(layerId)
    if (!past) this.personal.toggle('hidden', layerId, hidden)
    this.notify()
  }

  /** Bring something of the past back (put-back.ts): one step, undone at once. */
  applyEdits(edits: Edit[]) {
    this.commit(
      edits.map(({ op, layer_id, feature_id, data }) => this.change(op, layer_id, feature_id, data))
    )
  }

  setActive(layerId: string) {
    this.activeLayer = layerId
    this.notify()
  }
}
