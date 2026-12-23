// Fork: "My layers": layers people make on the map, saved in the database
// (web-backend/src/fork/userdata.py) with a history that can be played back.
// They can hold military and emergency symbols (MIL-STD-2525C, as in ODINv2),
// pictures, markers, drawings, and copies of map features, which are drawn like
// the originals and stay visible when the originals are hidden.
import { t } from '../../core/i18n.ts'
import { userLayersShortcuts } from './shortcuts.ts'
import { onEntriesChange } from '../../services/layer-entries.ts'
import { onLive } from '../../services/live.ts'
import { connectSightPanel } from './measure/sight-panel.ts'
import { findFeature } from './state/reconcile.ts'
import { ForkModule, type KeyRow } from '../../types.ts'
import { Store } from './state/store.ts'
import { Renderer } from './map/render.ts'
import { Tools } from './map/tools.ts'
import { Workspace } from './ui/workspace.ts'
import { Interactions } from './map/interactions.ts'
import { addLegend } from '../../services/legend.ts'
import { userLegend } from './map/legend.ts'
import { mapMode } from '../../services/map-mode.ts'
import { layerOrder, sortLayers } from './ui/outliner/order.ts'
import { LngLatBounds } from 'maplibre-gl'
import { ItemSearch } from './search.ts'
import { Layer, LayerGroup } from '@russss/maplibregl-layer-switcher'
import { badge } from './map/status-badge.ts'
import { STATUS_PREFIX, statusLayers, statusSource } from './map/status-layers.ts'
import { STATES } from './model/status.constants.ts'
import { stateName } from './model/status.ts'
import { connectStatusDetails, type StatusDisplay } from './ui/status-details.ts'
import { connectFloors, drawFloors, floorsLayers, floorsSource } from './map/floors.ts'

// Set once My layers start (init), read by the search box's provider and its pick.
let started: { store: Store; tools: Tools } | undefined

/** The search box's My layers items, in the layers list's order. */
const itemSearch = new ItemSearch(() => {
  if (!started) return undefined
  const { store } = started
  const layers = sortLayers(
    [...store.layers.values()],
    layerOrder([...store.layers.values()], store.personal)
  )
  return { layers, hidden: store.hidden }
})

/** The statuses' entry in the layer switcher (in the map's address). */
const STATUS_SWITCHER_ID = 'statuses'
const KEY_BADGE_PX = 22
const statusesTitle = () => t('userlayers.statuses', 'Statuses')

const userlayers: ForkModule = {
  // Copied buildings' floors (map/floors.ts), statuses on map features
  // (map/status-layers.ts); the items themselves: the renderer.
  sources: () => ({ ...floorsSource(), ...statusSource() }),
  layers: () => [...floorsLayers(), ...statusLayers()],
  // A click on a status's outline opens the feature; its badge: My layers' own click.
  labelLayers: () => statusLayers().map((layer) => layer.id),
  // Off: the map as if there were no statuses.
  switcherGroups: () => [
    new LayerGroup(t('userlayers.title', 'My layers'), [
      new Layer(STATUS_SWITCHER_ID, statusesTitle(), STATUS_PREFIX, true)
    ])
  ],
  key: async () => [
    {
      title: statusesTitle(),
      rows: [
        ...STATES.map((state): KeyRow => [stateName(state), badge(state, {}, KEY_BADGE_PX)]),
        [
          t('userlayers.status.unconfirmed', 'Not confirmed'),
          badge('damaged', { unconfirmed: true }, KEY_BADGE_PX)
        ],
        [
          t('userlayers.status.disputed', 'Another layer says otherwise'),
          badge('damaged', { disputed: true }, KEY_BADGE_PX)
        ]
      ]
    }
  ],
  shortcuts: userLayersShortcuts,
  searchProviders: () => [itemSearch],
  // An item picked in the search box is selected, as a click on it would.
  searchSelected: (result) => {
    const itemId = itemSearch.pickedItem(result)
    if (itemId) started?.tools.select(itemId)
  },
  init: ({ map, primaryLayers, layerSwitcher }) => {
    const store = new Store()
    connectSightPanel(map, {
      item: (id) => findFeature(store.layers, id)?.feature,
      onChange: (listener) => store.onChange(listener)
    })
    const renderer = new Renderer(map, primaryLayers)
    // The layers are drawn in the list's order (yours: state/personal.ts).
    renderer.orderOf = () => layerOrder([...store.layers.values()], store.personal)
    renderer.canEditItem = (feature) => store.view.canEditItem(store.layerOf(feature.id), feature)
    const tools = new Tools(map, store, renderer, primaryLayers)
    started = { store, tools }
    connectFloors(
      map,
      (id) => {
        const found = findFeature(store.layers, id)
        return found && store.view.live && !store.hidden.has(found.layerId) ? found.feature : undefined
      },
      () => void renderer.render(store.layers, store.hidden)
    )
    const workspace = new Workspace(map, store, tools, renderer)
    map.addControl(workspace, 'top-right')
    const display: StatusDisplay = {
      shown: () => layerSwitcher._visible.includes(STATUS_SWITCHER_ID),
      show: () => layerSwitcher.setVisibility(STATUS_SWITCHER_ID, true)
    }
    const redrawStatusDetails = connectStatusDetails({
      map,
      store,
      tools,
      display,
      save: () => (workspace.isOpen ? null : () => workspace.save())
    })
    onEntriesChange(layerSwitcher, redrawStatusDetails)
    const interactions = new Interactions(map, store, tools, renderer, () => workspace.isOpen)
    workspace.itemMenu = (feature, layerId) => interactions.itemMenu(feature, layerId)

    // Clicks My layers handles (its features, or a tool in use) don't open
    // upstream's info popups.
    mapMode.claimClicks((e) => tools.capturesClick(e))

    store.onChange(() => {
      // While the past is shown (history, a situation), the live layers wait.
      renderer.conflicted = new Set(
        store.conflicts.filter((c) => c.key.startsWith('feature:')).map((c) => c.key.slice('feature:'.length))
      )
      if (store.view.live) void renderer.render(store.layers, store.hidden)
      // The selection may have been deleted or changed; a copied building's floor
      // shown too (hidden with its layer).
      tools.refreshSelection()
      drawFloors()
    })
    // On a printed map: each layer shown, with what of it is in the printed area
    // (in the list's order).
    addLegend((map, area) => {
      const corners = [
        map.unproject([area.x, area.y]),
        map.unproject([area.x + area.w, area.y]),
        map.unproject([area.x, area.y + area.h]),
        map.unproject([area.x + area.w, area.y + area.h])
      ]
      const bounds = new LngLatBounds(corners[0], corners[0])
      for (const c of corners) bounds.extend(c)
      const layers = sortLayers(
        [...(store.view.past ?? store.layers).values()].filter(
          (l) => store.view.past || !store.hidden.has(l.id)
        ),
        layerOrder([...store.layers.values()], store.personal)
      )
      return userLegend(layers, bounds, (item) => !item.properties.status || display.shown())
    })
    void store.load()
    void store.personal.load()
    // Others' saved changes, as they come (docs/plans/archive/sync.md, phase 4).
    onLive('changes', () => void store.refresh())
    onLive('access', () => void store.refresh())
  }
}

export default userlayers
