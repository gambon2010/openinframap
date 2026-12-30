// Fork: My layers' backend calls (api.ts): its types.
import { LayerAccess, SavedChange, UserFeature, UserLayer } from '../model/model.ts'

export interface LoadedLayer {
  id: string
  name: string
  style: UserLayer['style']
  access: LayerAccess
  received?: UserLayer['received']
  owner: string | null
  version: number
  updated_by: string | null
  updated_at: string
  /** With their version, updated_by and updated_at too. */
  features: UserFeature[]
}

/** The layers you can see, and the log's last change they include. */
export interface Everything {
  last_change: number
  layers: LoadedLayer[]
}

/** What changed since a change of the log, as it is now (userdata/news.py). */
export interface News {
  last: number
  layers: Omit<LoadedLayer, 'features'>[]
  features: (UserFeature & { layer_id: string })[]
  gone_layers: string[]
  /** And who changed them last. */
  gone_features: { id: string; by: string | null }[]
}

/** The saved changes since one, and your access to every layer you could see. */
export interface History {
  changes: SavedChange[]
  access: Record<string, LayerAccess>
}

/** A named moment: the layers as they were after a saved change (userdata.situation). */
export interface Situation {
  id: number
  name: string
  change_id: number
  author: string | null
  created_at: string
  /** When that change was saved. */
  at: string | null
  /** The layers it covers (null: all, one from before they were kept). */
  layers: string[] | null
  /** The moment of the items' own dates it shows (null: all, whatever their dates). */
  moment: string | null
  /** Put aside, by whom: it can be brought back. */
  removed_at: string | null
  removed_by: string | null
  /** You may rename it, remove it or bring it back. */
  may_change: boolean
}

/** Who a layer is shared with (its owner only). */
export interface LayerSharing {
  owner: string | null
  people: { id: number; name: string; level: 'view' | 'modify' | null }[]
}
