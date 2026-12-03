// Fork: what the left details panel shows for My layers: the selected item's card
// (editor.ts), one card for several selected items, nothing while a past version
// is shown. A locked layer's card can be looked at, not changed.
import { askToConfirm } from '../../../ui/ask.ts'
import { el } from 'redom'
import { toolIcon } from './tool-icons.ts'
import { t } from '../../../core/i18n.ts'
import { leftColumn } from '../../../ui/left-column.ts'
import { UserFeature, UserLayer } from '../model/model.ts'
import { buildBulkCard, buildEditor } from './editor/index.ts'
import { geometryCentre, translateGeometry } from '../map/geometry.ts'
import type { Workspace } from './workspace.ts'

export class Inspector {
  // Which item (and version) the card shows, so it's only rebuilt when it changes.
  private editorKey: string | null = null
  private ws: Workspace

  constructor(ws: Workspace) {
    this.ws = ws
  }

  /** The card for what's selected now: one item's, several items' together, or none. */
  async sync() {
    const { store, tools } = this.ws
    const live = store.view.live
    const ids = live ? tools.selection() : []
    if (ids.length > 1) {
      this.showSeveral(ids)
      return
    }
    const id = live ? tools.selected : null
    const layer = id ? store.layerOf(id) : undefined
    const feature = id ? layer?.features.get(id) : undefined
    if (id && layer && feature) this.showOne(id, layer, feature)
    else this.closeCard()
  }

  /** One card for several selected items: changed, moved or deleted together. */
  private showSeveral(ids: string[]) {
    const { store, tools } = this.ws
    const view = store.view
    const items = this.itemsOf(ids)
    const key = `bulk:${JSON.stringify(items.map((i) => [i.layer.id, i.feature]))}`
    if (key === this.editorKey) return
    this.editorKey = key
    // Asked at each action: a layer may be locked while the card is open.
    const editable = () => items.filter((i) => view.canEditItem(i.layer, i.feature))
    const card = buildBulkCard(items, [...store.layers.values()], {
      updateEach: (change) =>
        store.updateFeatures(
          editable()
            .map((i) => ({
              layerId: i.layer.id,
              feature: { ...i.feature, properties: change(i.feature.properties) }
            }))
            .filter((c): c is { layerId: string; feature: UserFeature } => c.feature.properties !== null)
        ),
      moveTo: (layerId) =>
        store.moveFeatures(
          editable()
            .filter((i) => i.layer.id !== layerId)
            .map((i) => i.feature.id),
          layerId
        ),
      remove: () =>
        void askToConfirm(
          t('userlayers.delete-items', 'Delete items'),
          t('userlayers.delete-n', 'Delete these {{count}} items?', { count: items.length }),
          t('userlayers.delete', 'Delete')
        ).then((yes) => yes && tools.deleteSelected()),
      clear: () => tools.select(null),
      canEdit: (l) => view.canEdit(l)
    })
    this.showCard(card, key)
  }

  /** The selected items with their layers (those still there). */
  private itemsOf(ids: string[]): { layer: UserLayer; feature: UserFeature }[] {
    const { store } = this.ws
    const items: { layer: UserLayer; feature: UserFeature }[] = []
    for (const id of ids) {
      const layer = store.layerOf(id)
      const feature = layer?.features.get(id)
      if (layer && feature) items.push({ layer, feature })
    }
    return items
  }

  /** One item's card: read-only in a locked layer, or for a locked item. */
  private showOne(id: string, layer: UserLayer, feature: UserFeature) {
    const { store, tools } = this.ws
    const view = store.view
    const key = `${id}:${layer.id}:${JSON.stringify(feature)}`
    if (key === this.editorKey) return
    this.editorKey = key
    // Keep the focus where it was (each change rebuilds the editor).
    const focused = (document.activeElement as HTMLElement | null)?.getAttribute?.('data-field')
    const editor = buildEditor(feature, layer, [...store.layers.values()], {
      update: (properties) => store.updateFeature(layer.id, { ...feature, properties }),
      setGeometry: (geometry) => store.updateFeature(layer.id, { ...feature, geometry }),
      moveTo: (layerId) => store.moveFeature(id, layerId),
      duplicate: () => this.duplicate(layer.id, feature),
      remove: () => tools.deleteSelected(),
      done: () => tools.select(null),
      canEdit: (l) => view.canEdit(l)
    })
    if (!view.canEditItem(layer, feature)) makeReadOnly(editor, view.canEdit(layer) && isLocked(feature))
    if (view.canEdit(layer)) {
      editor.querySelector('.oim-popup-header')?.append(this.lockButton(layer, feature))
    }
    this.showCard(editor, key)
    if (focused) editor.querySelector<HTMLElement>(`[data-field="${CSS.escape(focused)}"]`)?.focus()
  }

  /** A padlock in the title bar, before minimise and close, locking or unlocking this
   * one item (any item, e.g. a measurement to keep as it is). */
  private lockButton(layer: UserLayer, feature: UserFeature): HTMLButtonElement {
    const locked = isLocked(feature)
    const title = locked
      ? t('userlayers.unlock-item-title', 'Allow changes to this item again')
      : t('userlayers.lock-item-title', 'Keep this item from being changed, moved or deleted')
    const lock = el(
      'button.oim-side-panel-button.oim-ul-item-lock',
      toolIcon(locked ? 'lock' : 'unlock', 16),
      {
        type: 'button',
        title,
        'aria-label': title,
        'aria-pressed': String(locked)
      }
    ) as HTMLButtonElement
    lock.onclick = () =>
      this.ws.store.updateFeature(layer.id, {
        ...feature,
        properties: { ...feature.properties, locked: locked ? undefined : true }
      })
    return lock
  }

  /** A card in the details panel; closed (×, Esc) or replaced by another feature's
   * details, it deselects. */
  private showCard(card: HTMLElement, key: string) {
    leftColumn.details.show(card, () => {
      if (this.editorKey === key) {
        this.editorKey = null
        this.ws.tools.select(null)
      }
    })
  }

  /** Nothing selected: the card shown, if any, closed. */
  private closeCard() {
    if (!this.editorKey) return
    this.editorKey = null
    leftColumn.details.close()
  }

  /** A copy of an item, a little to the side, selected. */
  private duplicate(layerId: string, feature: UserFeature) {
    const { map, store, tools } = this.ws
    // 24 px to the right and down, whatever the zoom.
    const centre = geometryCentre(feature.geometry)
    const p = map.project(centre)
    const moved = map.unproject([p.x + 24, p.y + 24])
    const geometry = translateGeometry(feature.geometry, moved.lng - centre[0], moved.lat - centre[1])
    const id = store.addFeature(layerId, geometry, structuredClone(feature.properties))
    tools.select(id)
  }
}

function isLocked(feature: UserFeature): boolean {
  return Boolean(feature.properties.locked)
}

/** A card that can be looked at, not changed: its controls off (but Done), and a note
 * saying why (the item locked, or its layer). */
function makeReadOnly(editor: HTMLElement, itemLocked: boolean) {
  editor
    .querySelectorAll<HTMLButtonElement | HTMLInputElement>('input, select, textarea, button')
    .forEach((c) => {
      if (!c.classList.contains('primary')) c.disabled = true
    })
  const note = itemLocked
    ? t('userlayers.item-locked-note', 'Locked: unlock it to change, move or delete it.')
    : t('userlayers.locked-note', 'In a locked layer: unlock it in the list to change this.')
  editor.insertBefore(el('p.oim-ul-locked-note', note), editor.children[1] ?? null)
}
