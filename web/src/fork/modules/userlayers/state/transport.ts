// Fork: My layers on the server (docs/plans/archive/live-sync.md): loading the layers, then
// only what's new, and sending changes with the versions they started from.
import { Change, UserLayer } from '../model/model.ts'
import { loadAll, loadNews, saveChanges } from './api.ts'
import type { LoadedLayer, News } from './api.types.ts'
import { cloneLayers } from './changes.ts'
import { Bases, changeKey } from './reconcile.ts'

/** The layers as saved on the server, and the last change of its log they include. */
export interface Saved {
  last: number
  layers: Map<string, UserLayer>
  /** The items gone since the page opened: who deleted them. */
  deletedBy: Map<string, string | null>
}

export const nothingSaved = (): Saved => ({ last: 0, layers: new Map(), deletedBy: new Map() })

function layerFrom(
  {
    id,
    name,
    style,
    access,
    received,
    owner,
    version,
    updated_by,
    updated_at
  }: Omit<LoadedLayer, 'features'>,
  features: UserLayer['features']
): UserLayer {
  return { id, name, style, access, received, owner, version, updated_by, updated_at, features }
}

/** Everything you can see. */
export async function loadSaved(): Promise<Saved> {
  const { last_change, layers } = await loadAll()
  return {
    last: last_change,
    deletedBy: new Map(),
    layers: new Map(
      layers.map((layer) => [layer.id, layerFrom(layer, new Map(layer.features.map((f) => [f.id, f])))])
    )
  }
}

/** What's saved, with what's new since. */
export async function catchUp(saved: Saved): Promise<Saved> {
  return withNews(saved, await loadNews(saved.last))
}

/**
 * Send changes, in order, with the versions they started from: the server applies all of
 * them or none (StaleError: someone else saved some of them meanwhile; RefusedError).
 * Gives what's saved after them.
 */
export async function send(changes: Change[], bases: Bases, saved: Saved): Promise<Saved> {
  const keys = new Set(changes.map(changeKey))
  const versions = Object.fromEntries(
    Object.entries(bases)
      .filter(([key]) => keys.has(key))
      .map(([key, base]) => [key, base.version])
  )
  return withNews(saved, await saveChanges(changes, versions, saved.last))
}

async function withNews(saved: Saved, news: News): Promise<Saved> {
  // The database was replaced by an older one meanwhile.
  if (news.last < saved.last) return loadSaved()
  return {
    last: news.last,
    layers: applyNews(saved.layers, news),
    deletedBy: new Map([...saved.deletedBy, ...news.gone_features.map(({ id, by }) => [id, by] as const)])
  }
}

/** The layers with what's new put in. */
export function applyNews(before: Map<string, UserLayer>, news: News): Map<string, UserLayer> {
  const layers = cloneLayers(before)
  for (const id of news.gone_layers) layers.delete(id)
  for (const layer of news.layers)
    layers.set(layer.id, layerFrom(layer, layers.get(layer.id)?.features ?? new Map()))
  const moved = new Map(news.features.map((feature) => [feature.id, feature.layer_id]))
  const gone = new Set(news.gone_features.map(({ id }) => id))
  for (const layer of layers.values())
    for (const id of layer.features.keys())
      if (gone.has(id) || (moved.has(id) && moved.get(id) !== layer.id)) layer.features.delete(id)
  for (const { layer_id, ...feature } of news.features)
    layers.get(layer_id)?.features.set(feature.id, feature)
  return layers
}
