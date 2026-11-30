// Fork: My layers' items found by the search box (spec 10.111), by the same words as
// the layers list's own search (outliner/filter.ts: all of them, in an item's name,
// type, details or notes), above the map's results for an equally good match: they're
// yours. Picked: the map goes there and the item is selected.
import pointOnFeature from '@turf/point-on-feature'
import { t } from '../../core/i18n.ts'
import type { ISearchProvider, SearchResult } from '../../../search/search.ts'
import type { UserLayer } from './model/model.ts'
import { featureLabel } from './model/labels.ts'
import { matches } from './ui/outliner/filter.ts'

/** Their score: above the backend's best (0.9), below a grid reference (1). */
const FIRST_SCORE = 0.95
const SCORE_STEP = 0.001
/** At most this many, so the map's results still show (the box lists 10). */
const MOST = 5

/** An item found: the result the box shows, and the item it is. */
export interface ItemFound {
  result: SearchResult
  itemId: string
}

/** The items matching a query, in the list's order (layer by layer). */
export function findItems(layers: UserLayer[], hidden: Set<string>, query: string): ItemFound[] {
  if (!query.trim()) return []
  const found: ItemFound[] = []
  for (const layer of layers) {
    for (const feature of layer.features.values()) {
      if (found.length === MOST) return found
      if (!matches(feature, query, new Set())) continue
      const [longitude, latitude] = pointOnFeature(feature).geometry.coordinates
      found.push({
        itemId: feature.id,
        result: {
          name: featureLabel(feature),
          description: whereItIs(layer, hidden),
          latitude,
          longitude,
          score: FIRST_SCORE - found.length * SCORE_STEP
        }
      })
    }
  }
  return found
}

/** "In Recon (My layers)", and whether that layer is hidden. */
function whereItIs(layer: UserLayer, hidden: Set<string>): string {
  const where = t('userlayers.search.in-layer', 'In {{layer}} (My layers)', { layer: layer.name })
  return hidden.has(layer.id) ? `${where}, ${t('userlayers.search.hidden', 'hidden')}` : where
}

/** The search box's provider: the store's items as the search asks (none until My
 * layers are loaded); remembers which item each result is, for pickedItem. */
export class ItemSearch implements ISearchProvider {
  private items = new WeakMap<SearchResult, string>()

  constructor(private readonly source: () => { layers: UserLayer[]; hidden: Set<string> } | undefined) {}

  async search(query: string): Promise<SearchResult[]> {
    const store = this.source()
    if (!store) return []
    const found = findItems(store.layers, store.hidden, query)
    for (const { result, itemId } of found) this.items.set(result, itemId)
    return found.map(({ result }) => result)
  }

  /** The item a picked result is, if it's one of these. */
  pickedItem(result: SearchResult): string | undefined {
    return this.items.get(result)
  }
}
