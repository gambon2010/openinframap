// Fork: working on My layers' items directly on the map (docs/plans/my-layers-v3.md):
// - hover: a tooltip with the item's name, type and status;
// - right-click: the item's menu (item-menu.tsx, the list's too), and showing the place
//   to the others there;
// - double-click: rename (opens the card with the name ready to type);
// - Ctrl+C / Ctrl+V: copy the selected item, paste it where the pointer is.
import { Map, MapGeoJSONFeature, MapMouseEvent, PointLike } from 'maplibre-gl'
import { Store } from '../state/store.ts'
import { Tools } from './tools.ts'
import { Renderer } from './render.ts'
import { geometryCentre, translateGeometry } from './geometry.ts'
import { UserFeature, UserLayer } from '../model/model.ts'
import { kindOf } from '../kinds/index.ts'
import { featureLabelParts } from '../model/labels.ts'
import { t } from '../../../core/i18n.ts'
import { openContextMenu, type MenuItem } from '../../../ui/context-menu.tsx'
import { PointedItem } from '../ui/item-tooltip.tsx'
import { itemMenu } from './item-menu.tsx'
import { mapMode } from '../../../services/map-mode.ts'
import { findFeature } from '../state/reconcile.ts'

export class Interactions {
  private map: Map
  private store: Store
  private tools: Tools
  private renderer: Renderer
  private isOpen: () => boolean
  /** The item under the pointer, said beside it (ui/item-tooltip.tsx). */
  readonly pointed = new PointedItem()
  /** Showing the others a place (ui/pings.tsx, given by index.tsx). */
  pointing?: { readonly possible: boolean; point(lon: number, lat: number): Promise<void> }
  /** The menu of an item of the past (ui/put-back.ts, given by index.tsx). */
  pastMenu?: (feature: UserFeature, layerId: string) => MenuItem[]
  private clipboard: UserFeature | null = null
  private pointer: [number, number] | null = null

  constructor(map: Map, store: Store, tools: Tools, renderer: Renderer, isOpen: () => boolean) {
    this.map = map
    this.store = store
    this.tools = tools
    this.renderer = renderer
    this.isOpen = isOpen
    map.on('mousemove', (e) => this.hover(e))
    map.on('mouseout', () => this.pointed.hide())
    map.on('contextmenu', (e) => this.contextMenu(e))
    map.on('dblclick', (e) => this.rename(e))
    document.addEventListener('keydown', (e) => this.keydown(e))
  }

  /** The My layers item under a point, if any (and where it is stored). */
  private itemAt(point: PointLike): { feature: UserFeature; layerId: string } | null {
    const layers = this.renderer.featureLayerIds()
    if (!layers.length) return null
    const [x, y] = Array.isArray(point) ? point : [(point as { x: number }).x, (point as { y: number }).y]
    const hit: MapGeoJSONFeature | undefined = this.map.queryRenderedFeatures(
      [
        [x - 5, y - 5],
        [x + 5, y + 5]
      ],
      { layers }
    )[0]
    const id = hit?.properties.fid
    if (!id) return null
    return findFeature(this.store.shown.layers, String(id))
  }

  // --- Hover ----------------------------------------------------------------------

  private hover(e: MapMouseEvent) {
    this.pointer = [e.lngLat.lng, e.lngLat.lat]
    const busy = this.tools.tool.mode !== 'select' || e.originalEvent.buttons
    const item = busy ? null : this.itemAt(e.point)
    if (item) this.pointed.show(item.feature, e.point.x, e.point.y)
    else this.pointed.hide()
  }

  // --- Right-click menu --------------------------------------------------------------

  /** An item's right-click menu (item-menu.tsx), as the list shows it too; an item of
   * the past has its own. */
  itemMenu(feature: UserFeature, layerId: string): MenuItem[] {
    if (!this.store.view.live) return this.pastMenu?.(feature, layerId) ?? []
    return itemMenu(
      {
        store: this.store,
        rename: (id) => this.focusName(id),
        duplicate: (f, l) => this.paste(f, l, 'beside'),
        copy: (f) => (this.clipboard = structuredClone(f))
      },
      feature,
      layerId
    )
  }

  /** On the map, the menu says which item it's for (the list's row already does). */
  private contextMenu(e: MapMouseEvent) {
    if (!this.tools.enabled && !this.isInPast()) return
    const [ofItem, ofPlace] = [this.itemEntries(this.itemAt(e.point)), this.pointEntries(e.lngLat)]
    const both = ofItem.length && ofPlace.length
    const items: MenuItem[] = both ? [...ofItem, 'separator', ...ofPlace] : [...ofItem, ...ofPlace]
    if (!items.length) return
    e.preventDefault()
    e.originalEvent.preventDefault()
    this.pointed.hide()
    openContextMenu(e.originalEvent.clientX, e.originalEvent.clientY, items)
  }

  /** The past is shown, and no other tool (measuring) has the map. */
  private isInPast(): boolean {
    return !this.store.view.live && !mapMode.current
  }

  private itemEntries(item: ReturnType<Interactions['itemAt']>): MenuItem[] {
    if (!item) return []
    const { name, what } = featureLabelParts(item.feature)
    return [{ heading: name || what }, ...this.itemMenu(item.feature, item.layerId)]
  }

  /** "Look here", when there's someone to look. */
  private pointEntries({ lng, lat }: MapMouseEvent['lngLat']): MenuItem[] {
    const { pointing } = this
    if (!pointing?.possible || !this.isOpen() || this.tools.tool.mode !== 'select') return []
    const label = t('userlayers.ping.show', 'Show the others this place')
    return [{ label, run: () => void pointing.point(lng, lat) }]
  }

  // --- Rename, copy and paste --------------------------------------------------------------

  /** Select an item and put the cursor in its name, on the card. */
  private focusName(id: string) {
    this.tools.select(id)
    // The card is drawn once the selection's change has gone round.
    let tries = 0
    const focus = () => {
      const input = document.querySelector<HTMLInputElement>('.oim-ul-editor input[data-field="title"]')
      if (input && !input.matches(':disabled')) {
        input.focus()
        input.select()
      } else if (tries++ < 20) setTimeout(focus, 50)
    }
    focus()
  }

  private rename(e: MapMouseEvent) {
    if (this.tools.tool.mode !== 'select' || !this.tools.enabled) return
    const item = this.itemAt(e.point)
    if (!item) return
    e.preventDefault() // no zoom
    this.focusName(item.feature.id)
  }

  /** Paste a copy: at the pointer, or just beside the original. */
  private paste(feature: UserFeature, layerId: string | null, where: 'pointer' | 'beside') {
    const centre = geometryCentre(feature.geometry)
    let to: [number, number]
    if (where === 'pointer' && this.pointer) {
      to = this.pointer
    } else {
      // 24 px to the right and down, whatever the zoom.
      const p = this.map.project(centre)
      const moved = this.map.unproject([p.x + 24, p.y + 24])
      to = [moved.lng, moved.lat]
    }
    const [dLng, dLat] = [to[0] - centre[0], to[1] - centre[1]]
    // Into the given layer, else the "Into" one, else any that isn't locked.
    const open = (id: string | null) => (id && this.store.view.canEdit(this.store.layers.get(id)) ? id : null)
    const target =
      open(layerId) ??
      open(this.store.activeLayer) ??
      [...this.store.layers.values()].find((l) => this.store.view.canEdit(l))?.id
    if (!target) return
    const id = this.store.addFeature(
      target,
      translateGeometry(feature.geometry, dLng, dLat),
      structuredClone(feature.properties)
    )
    this.tools.select(id)
  }

  /** The item keys: F2 renames the selected item, Ctrl+D duplicates it, Ctrl+C / Ctrl+V
   * copy and paste (as its right-click menu does). */
  private keydown(e: KeyboardEvent) {
    if (!this.isOpen() || !this.tools.enabled) return
    if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return
    const selected = this.selectedItem()
    if (e.key === 'F2' && selected && this.store.view.canEditItem(selected.layer, selected.feature)) {
      e.preventDefault()
      this.focusName(selected.feature.id)
      return
    }
    if (!(e.ctrlKey || e.metaKey)) return
    const key = e.key.toLowerCase()
    const copiable = selected && !kindOf(selected.feature.properties).single
    // Words selected on a card: the browser copies those.
    const isCopyingText = Boolean(window.getSelection()?.toString())
    if (key === 'c' && copiable && !isCopyingText) {
      this.clipboard = structuredClone(selected.feature)
      e.preventDefault()
    } else if (key === 'd' && copiable) {
      e.preventDefault()
      this.paste(selected.feature, selected.layer.id, 'beside')
    } else if (key === 'v' && this.clipboard) {
      e.preventDefault()
      this.paste(this.clipboard, this.store.activeLayer, 'pointer')
    }
  }

  /** The selected item and its layer, if one is selected. */
  private selectedItem(): { feature: UserFeature; layer: UserLayer } | null {
    const id = this.tools.selected
    const layer = id ? this.store.layerOf(id) : undefined
    const feature = id ? layer?.features.get(id) : undefined
    return layer && feature ? { feature, layer } : null
  }
}
