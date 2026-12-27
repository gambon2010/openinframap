// Fork: for the tests: My layers' server (userdata/changes.py, news.py) in memory: a log, a
// version for each layer and item, one row per item whichever its layer, geometries and
// keys given back as PostgreSQL does. Several stores can share it.
import type { Change, UserFeature } from '../model/model.ts'
import type { LoadedLayer, News } from './api.types.ts'
import { changeKey } from './reconcile.ts'

type Meta = Omit<LoadedLayer, 'features'>
type Item = UserFeature & { layer_id: string; version: number; updated_by: string }

/** An object's keys in another order (jsonb's). */
function reordered<T>(value: T): T {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value
  const entries = Object.entries(value).reverse()
  return Object.fromEntries(entries.map(([key, each]) => [key, reordered(each as unknown)])) as T
}

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status })

export class FakeServer {
  layers = new Map<string, Meta & { gone?: boolean }>()
  items = new Map<string, Item & { gone?: boolean }>()
  log: Change[] = []
  /** Unreachable. */
  down = false
  /** The next saves are done but their answer is lost. */
  losesAnswers = false
  /** Layers nobody may change any more. */
  readonly locked = new Set<string>()
  /** Waited for before answering a save. */
  gate: Promise<void> = Promise.resolve()

  /** What `fetch` is for someone. */
  fetchAs = (name: string) => async (url: string, init?: RequestInit) => {
    if (this.down) throw new TypeError('Failed to fetch')
    if (url.endsWith('/userdata')) return json({ last_change: this.log.length, layers: this.everything() })
    if (url.includes('/changes')) return json(this.news(Number(url.split('since=')[1])))
    if (!url.endsWith('/save')) return json({ value: null })
    await this.gate
    const response = this.save(name, JSON.parse(String(init?.body)))
    if (this.losesAnswers) throw new TypeError('Failed to fetch')
    return response
  }

  private save(
    name: string,
    { changes, bases, since }: { changes: Change[]; bases: Record<string, number>; since: number }
  ) {
    const version = (key: string) => {
      const id = key.slice(key.indexOf(':') + 1)
      const row = key.startsWith('layer:') ? this.layers.get(id) : this.items.get(id)
      return !row || this.isGone(row) ? 0 : row.version
    }
    const stale = Object.entries(bases).filter(([key, base]) => version(key) !== base)
    if (stale.length) return json({ error: 'stale', conflicts: stale.map(([key]) => key) }, 409)
    const refused = changes.findIndex((change) => this.locked.has(change.layer_id))
    if (refused >= 0) return json({ error: "You can't change that layer", change: refused }, 403)
    for (const change of changes) this.apply(name, change)
    return json(this.news(since))
  }

  /** One change made and logged. */
  apply(updated_by: string, change: Change) {
    const { op, layer_id, feature_id, data } = change
    this.log.push(change)
    if (op.startsWith('layer_')) {
      const before = this.layers.get(layer_id)
      this.layers.set(layer_id, {
        id: layer_id,
        name: data?.name ?? before?.name ?? 'Layer',
        style: reordered(data?.style ?? before?.style ?? {}),
        access: 'owner',
        owner: 'me',
        version: (before?.version ?? 0) + 1,
        updated_by,
        updated_at: change.made_at,
        gone: op === 'layer_delete'
      })
      return
    }
    const before = this.items.get(feature_id!)
    const { geometry, properties } = { ...before, ...data }
    this.items.set(feature_id!, {
      type: 'Feature',
      id: feature_id!,
      layer_id: op === 'feature_delete' ? (before?.layer_id ?? layer_id) : layer_id,
      geometry: reordered(geometry!),
      properties: reordered(properties!),
      version: (before?.version ?? 0) + 1,
      updated_by,
      gone: op === 'feature_delete'
    })
  }

  private everything(): LoadedLayer[] {
    return [...this.layers.values()]
      .filter((layer) => !layer.gone)
      .map((layer) => ({ ...layer, features: this.itemsOf(layer.id) }))
  }

  itemsOf(layerId: string): Item[] {
    return [...this.items.values()].filter((item) => !item.gone && item.layer_id === layerId)
  }

  /** Deleted, or in a layer that is. */
  private isGone(row: { gone?: boolean; layer_id?: string }): boolean {
    return !!row.gone || !!(row.layer_id && this.layers.get(row.layer_id)?.gone)
  }

  private news(since: number): News {
    const keys = new Set(this.log.slice(since).map(changeKey))
    const layers = [...this.layers.values()].filter((layer) => keys.has(`layer:${layer.id}`))
    const items = [...this.items.values()].filter((item) => keys.has(`feature:${item.id}`))
    return {
      last: this.log.length,
      layers: layers.filter((layer) => !layer.gone),
      features: items.filter((item) => !this.isGone(item)),
      gone_layers: layers.filter((layer) => layer.gone).map(({ id }) => id),
      gone_features: items
        .filter((item) => this.isGone(item))
        .map((item) => ({ id: item.id, by: item.updated_by }))
    }
  }
}
