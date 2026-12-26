// Fork: what the left details panel shows for My layers: the selected item's card
// (editor/index.tsx), one card for several selected items (editor/bulk.tsx), nothing
// while a past version is shown. A locked layer's card can be looked at, not changed.
import { t } from '../../../core/i18n.ts'
import { askToConfirm } from '../../../ui/ask.tsx'
import { leftColumn } from '../../../ui/left-column.tsx'
import { useChanges } from '../../../ui/react/use-changes.ts'
import { geometryCentre, translateGeometry } from '../map/geometry.ts'
import type { UserFeature, UserLayer } from '../model/model.ts'
import { BulkCard } from './editor/bulk.tsx'
import { ItemCard } from './editor/index.tsx'
import type { BulkActions, EditorActions } from './editor/types.ts'
import type { Workspace } from './workspace.tsx'

/** A copy goes this much to the right and down, whatever the zoom (pixels). */
const COPY_OFFSET = 24

interface SelectedItem {
  layer: UserLayer
  feature: UserFeature
}

/** Opens and closes the card as the selection changes; the card itself follows the
 * items' changes. */
export class Inspector {
  /** The items whose card is shown (null: none). */
  private shownFor: string | null = null

  constructor(private readonly ws: Workspace) {}

  sync() {
    const selected = selectedItems(this.ws)
      .map(({ feature }) => feature.id)
      .join()
    if (!selected) this.closeCard()
    else if (selected !== this.shownFor) this.showCard(selected)
  }

  /** The card in the details panel; closed (×, Esc) or replaced by another feature's
   * details, it deselects. */
  private showCard(selected: string) {
    this.shownFor = selected
    leftColumn.details.show(<SelectionCard ws={this.ws} />, () => {
      if (this.shownFor !== selected) return
      this.shownFor = null
      this.ws.tools.select(null)
    })
  }

  /** Nothing selected: the card shown, if any, closed. */
  private closeCard() {
    if (!this.shownFor) return
    this.shownFor = null
    leftColumn.details.close()
  }
}

/** The selected items with their layers (those still there), while they're live. */
function selectedItems({ store, tools }: Workspace): SelectedItem[] {
  if (!store.view.live) return []
  return tools.selection().flatMap((id) => {
    const layer = store.layerOf(id)
    const feature = layer?.features.get(id)
    return layer && feature ? [{ layer, feature }] : []
  })
}

function SelectionCard({ ws }: { ws: Workspace }) {
  useChanges(ws)
  const items = selectedItems(ws)
  const layers = [...ws.store.layers.values()]
  // Being closed.
  if (!items.length) return null
  if (items.length > 1) return <BulkCard items={items} layers={layers} actions={bulkActions(ws)} />
  const [{ layer, feature }] = items
  return (
    <ItemCard
      key={feature.id}
      feature={feature}
      layer={layer}
      layers={layers}
      actions={itemActions(ws, layer, feature)}
    />
  )
}

function itemActions(ws: Workspace, layer: UserLayer, feature: UserFeature): EditorActions {
  const { store, tools } = ws
  return {
    update: (properties) => store.updateFeature(layer.id, { ...feature, properties }),
    setGeometry: (geometry) => store.updateFeature(layer.id, { ...feature, geometry }),
    moveTo: (layerId) => store.moveFeatures([feature.id], layerId),
    duplicate: () => duplicate(ws, layer.id, feature),
    remove: () => tools.deleteSelected(),
    done: () => tools.select(null),
    canEdit: (each) => store.view.canEdit(each)
  }
}

/** Several items' changes: only those that can be changed when it's done (a layer may
 * be locked while the card is open). */
function bulkActions(ws: Workspace): BulkActions {
  const { store, tools } = ws
  const editable = () =>
    selectedItems(ws).filter(({ layer, feature }) => store.view.canEditItem(layer, feature))
  return {
    updateEach: (change) =>
      store.updateFeatures(
        editable().flatMap(({ layer, feature }) => {
          const properties = change(feature.properties)
          return properties ? [{ layerId: layer.id, feature: { ...feature, properties } }] : []
        })
      ),
    moveTo: (layerId) => {
      const elsewhere = editable().filter(({ layer }) => layer.id !== layerId)
      store.moveFeatures(
        elsewhere.map(({ feature }) => feature.id),
        layerId
      )
    },
    remove: () => void deleteAll(ws),
    clear: () => tools.select(null),
    canEdit: (layer) => store.view.canEdit(layer)
  }
}

async function deleteAll(ws: Workspace) {
  const sure = await askToConfirm(
    t('userlayers.delete-items', 'Delete items'),
    t('userlayers.delete-n', 'Delete these {{count}} items?', { count: selectedItems(ws).length }),
    t('userlayers.delete', 'Delete')
  )
  if (sure) ws.tools.deleteSelected()
}

/** A copy of an item, a little to the side, selected. */
function duplicate({ map, store, tools }: Workspace, layerId: string, feature: UserFeature) {
  const centre = geometryCentre(feature.geometry)
  const { x, y } = map.project(centre)
  const moved = map.unproject([x + COPY_OFFSET, y + COPY_OFFSET])
  const geometry = translateGeometry(feature.geometry, moved.lng - centre[0], moved.lat - centre[1])
  tools.select(store.addFeature(layerId, geometry, structuredClone(feature.properties)))
}
