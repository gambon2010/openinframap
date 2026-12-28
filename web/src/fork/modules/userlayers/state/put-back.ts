// Fork: "Put it back as it was here" (ui/put-back.ts): the changes that make an item or a
// layer again what it was in the past, on top of the layers as they are now. Nothing is
// rewritten: they're changes like any other. Pure.
import { type Change, type UserFeature, type UserLayer, isOpen, isOwner } from '../model/model.ts'
import { changesNothing, sameItem } from './changes.ts'
import { findFeature } from './reconcile.ts'

type Layers = Map<string, UserLayer>

/** A change to make, without when. */
export type Edit = Pick<Change, 'op' | 'layer_id' | 'feature_id' | 'data'>

/** Why it can't be: its layer is deleted; it's locked, or not yours to change; it's as it
 * was already. */
export type Blocked = 'layer-gone' | 'closed' | 'same'

export type PutBack = { edits: Edit[] } | { blocked: Blocked }

export function itemPutBack(live: Layers, item: UserFeature, layerId: string): PutBack {
  const layer = live.get(layerId)
  if (!layer) return { blocked: 'layer-gone' }
  const now = findFeature(live, item.id)
  const from = now && live.get(now.layerId)
  if (!isOpen(layer) || (from && !isOpen(from)) || now?.feature.properties.locked)
    return { blocked: 'closed' }
  if (now && from === layer && sameItem(now.feature, item)) return { blocked: 'same' }
  const { id: feature_id, geometry, properties } = item
  const put: Edit = {
    op: from === layer ? 'feature_update' : 'feature_create',
    layer_id: layerId,
    feature_id,
    data: { geometry, properties }
  }
  // In another layer since: out of it first (one item, for the server).
  if (from && from !== layer) return { edits: [{ op: 'feature_delete', layer_id: from.id, feature_id }, put] }
  return { edits: [put] }
}

/**
 * A layer: its name, look and items as they were; those made in it since are deleted, but
 * one moved into it since stays. Locked items are left alone, and the layer's lock too.
 * `asDeleted`: a deleted layer as it last was, as making it again brings its items back.
 */
export function layerPutBack(live: Layers, past: Layers, layerId: string, asDeleted?: UserLayer): PutBack {
  const was = past.get(layerId)
  if (!was) return { blocked: 'layer-gone' }
  const now = live.get(layerId)
  if (now ? !isOpen(now) : !isOwner(was)) return { blocked: 'closed' }
  const look = { name: was.name, style: { ...was.style, locked: undefined } }
  const start: Edit[] = []
  if (!now) start.push({ op: 'layer_create', layer_id: layerId, data: look })
  else if (!changesNothing(now, look)) start.push({ op: 'layer_update', layer_id: layerId, data: look })

  const onto = now ? live : new Map(live).set(layerId, { ...was, ...look, features: new Map() })
  const items = [...was.features.values()].flatMap((item) => {
    const put = itemPutBack(onto, item, layerId)
    return 'edits' in put ? put.edits : []
  })
  const madeSince = [...((now ?? asDeleted)?.features.values() ?? [])].filter(
    (item) => !findFeature(past, item.id) && !item.properties.locked
  )
  const deletions = madeSince.map((item): Edit => ({
    op: 'feature_delete',
    layer_id: layerId,
    feature_id: item.id
  }))
  const edits = [...start, ...items, ...deletions]
  return edits.length ? { edits } : { blocked: 'same' }
}
