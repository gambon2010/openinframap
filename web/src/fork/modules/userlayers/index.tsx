// Fork: "My layers": layers people make on the map, saved in the database
// (web-backend/src/fork/userdata.py) with a history that can be played back.
// They can hold military and emergency symbols (MIL-STD-2525C, as in ODINv2),
// pictures, markers, drawings, and copies of map features, which are drawn like
// the originals and stay visible when the originals are hidden.
import { Changes } from '../../core/changes.ts'
import { t } from '../../core/i18n.ts'
import { slotIn } from '../../ui/react/mount.tsx'
import { userLayersShortcuts } from './shortcuts.ts'
import { onEntriesChange } from '../../services/layer-entries.ts'
import { onLive } from '../../services/live.ts'
import { connectSightPanel } from './measure/sight-panel.tsx'
import { findFeature } from './state/reconcile.ts'
import { ForkModule, type KeyRow } from '../../types.ts'
import { Store } from './state/store.ts'
import { Renderer } from './map/render.ts'
import { Tools } from './map/tools.ts'
import { Workspace } from './ui/workspace.tsx'
import { pastItemMenu } from './ui/put-back.ts'
import { Interactions } from './map/interactions.ts'
import { type LegendArea, addLegend } from '../../services/legend.ts'
import { reachLegend } from './radio/legend.ts'
import { reflectionPointer } from './radio/reflection-pointer.ts'
import { userLegend } from './map/legend.ts'
import { mapMode } from '../../services/map-mode.ts'
import { layerOrder, sortLayers } from './ui/outliner/order.ts'
import { LngLatBounds, type Map, type MapGeoJSONFeature } from 'maplibre-gl'
import { ItemSearch } from './search.ts'
import { Layer, LayerGroup, type LayerSwitcher } from '@russss/maplibregl-layer-switcher'
import { type LayerAsked, makeLayer } from '../../services/requests.ts'
import { STATUS_PREFIX, statusLayers, statusSource } from './map/status-layers.ts'
import { NOTES_PREFIX, noteLayers, noteSource } from './map/note-layers.ts'
import { NoteBadge } from './ui/note-badge.tsx'
import { STATES } from './model/status.constants.ts'
import { stateName } from './model/status.ts'
import { StatusBadge } from './ui/status-badge.tsx'
import { connectStatusDetails } from './ui/status-details.tsx'
import { connectStatusPicks } from './ui/status-picks.tsx'
import type { MarkDisplay, StatusContext } from './ui/status-set.ts'
import { ItemTooltip } from './ui/item-tooltip.tsx'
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

/** The statuses' and the notes' entries in the layer switcher (in the map's address). */
const STATUS_SWITCHER_ID = 'statuses'
const NOTES_SWITCHER_ID = 'notes'
const KEY_BADGE_PX = 22
const statusesTitle = () => t('userlayers.statuses', 'Statuses')
const notesTitle = () => t('userlayers.notes-on-map', 'Notes')

/** One of these entries, followed and switched on from the details. */
class MarkEntry extends Changes implements MarkDisplay {
  constructor(
    private readonly switcher: LayerSwitcher,
    private readonly id: string
  ) {
    super()
    onEntriesChange(switcher, () => this.notify())
  }

  shown = () => this.switcher._visible.includes(this.id)
  show = () => this.switcher.setVisibility(this.id, true)
}

/** A point another module asks a layer of, as a marker. */
const markerAt = ({ name, notes, lon, lat }: LayerAsked['points'][number]) => ({
  geometry: { type: 'Point' as const, coordinates: [lon, lat] },
  properties: { kind: 'marker' as const, name, notes }
})

/** The ground in a part of the map. */
function groundIn(map: Map, area: LegendArea): LngLatBounds {
  const corners = [
    map.unproject([area.x, area.y]),
    map.unproject([area.x + area.w, area.y]),
    map.unproject([area.x, area.y + area.h]),
    map.unproject([area.x + area.w, area.y + area.h])
  ]
  const bounds = new LngLatBounds(corners[0], corners[0])
  for (const corner of corners) bounds.extend(corner)
  return bounds
}

const userlayers: ForkModule = {
  // Copied buildings' floors (map/floors.ts), statuses and notes on
  // map features (map/status-layers.ts, note-layers.ts); the items themselves: the renderer.
  sources: () => ({ ...floorsSource(), ...statusSource(), ...noteSource() }),
  layers: () => [...floorsLayers(), ...statusLayers(), ...noteLayers()],
  // A click on a status's outline opens the feature; its badge or a note's: My layers'
  // own click.
  labelLayers: () => [...statusLayers(), ...noteLayers()].map((layer) => layer.id),
  // Off: the map as if there were none.
  switcherGroups: () => [
    new LayerGroup(t('userlayers.title', 'My layers'), [
      new Layer(STATUS_SWITCHER_ID, statusesTitle(), STATUS_PREFIX, true),
      new Layer(NOTES_SWITCHER_ID, notesTitle(), NOTES_PREFIX, true)
    ])
  ],
  key: async () => [
    {
      title: statusesTitle(),
      rows: [
        ...STATES.map((state): KeyRow => [
          stateName(state),
          <StatusBadge state={state} size={KEY_BADGE_PX} />
        ]),
        [
          t('userlayers.status.unconfirmed', 'Not confirmed'),
          <StatusBadge state="damaged" marks={{ unconfirmed: true }} size={KEY_BADGE_PX} />
        ],
        [
          t('userlayers.status.disputed', 'Another layer says otherwise'),
          <StatusBadge state="damaged" marks={{ disputed: true }} size={KEY_BADGE_PX} />
        ]
      ]
    },
    { title: notesTitle(), rows: [[t('userlayers.what.note', 'Note'), <NoteBadge size={KEY_BADGE_PX} />]] }
  ],
  shortcuts: userLayersShortcuts,
  searchProviders: () => [itemSearch],
  // An item picked in the search box is selected, as a click on it would.
  searchSelected: (result) => {
    const itemId = itemSearch.pickedItem(result)
    if (itemId) started?.tools.select(itemId)
  },
  init: ({ map, primaryLayers, layerSwitcher, infoPopup }) => {
    const store = new Store()
    connectSightPanel({
      map,
      item: (id) => findFeature(store.layers, id)?.feature,
      changes: store
    })
    reflectionPointer.connect(map)
    const renderer = new Renderer(map, primaryLayers)
    // The layers are drawn in the list's order (yours: state/personal.ts).
    renderer.orderOf = () => layerOrder([...store.shown.layers.values()], store.personal)
    const draw = () => void renderer.render(store.shown.layers, store.shown.hidden)
    renderer.canEditItem = (feature) => store.view.canEditItem(store.layerOf(feature.id), feature)
    renderer.isThere = (feature) => store.view.isThere(feature)
    const tools = new Tools(map, store, renderer, primaryLayers)
    started = { store, tools }
    makeLayer.answer(({ name, points }) => store.importLayer(name, points.map(markerAt)))
    connectFloors(
      map,
      (id) => {
        const found = findFeature(store.layers, id)
        if (!found || !store.view.live || store.hidden.has(found.layerId)) return undefined
        return store.view.isThere(found.feature) ? found.feature : undefined
      },
      draw
    )
    const workspace = new Workspace(map, store, tools, renderer)
    workspace.addToMap()
    const display = new MarkEntry(layerSwitcher, STATUS_SWITCHER_ID)
    const noteDisplay = new MarkEntry(layerSwitcher, NOTES_SWITCHER_ID)
    const statuses: StatusContext = {
      ws: workspace,
      display,
      noteDisplay,
      titleOf: (feature) =>
        infoPopup
          .nameTags(feature as MapGeoJSONFeature)
          .querySelector('h3')
          ?.textContent?.trim() ?? ''
    }
    connectStatusDetails(statuses)
    connectStatusPicks(statuses)
    const interactions = new Interactions(map, store, tools, renderer, () => workspace.isOpen)
    interactions.pointing = workspace.pings
    interactions.pastMenu = (feature, layerId) => pastItemMenu(workspace, feature, layerId)
    workspace.itemMenu = (feature, layerId) => interactions.itemMenu(feature, layerId)
    slotIn(map.getContainer(), <ItemTooltip pointed={interactions.pointed} />)

    // Clicks My layers handles (its features, or a tool in use) don't open
    // upstream's info popups.
    mapMode.claimClicks((e) => tools.capturesClick(e))

    store.onChange(() => {
      renderer.conflicted = new Set(
        store.conflicts.filter((c) => c.key.startsWith('feature:')).map((c) => c.key.slice('feature:'.length))
      )
      draw()
      // The selection may have been deleted or changed; a copied building's floor
      // shown too (hidden with its layer).
      tools.refreshSelection()
      drawFloors()
    })
    // On a printed map: each layer shown, with what of it is in the printed area
    // (in the list's order).
    addLegend((map, area) => {
      const bounds = groundIn(map, area)
      const layers = sortLayers(
        [...store.shown.layers.values()].filter((layer) => !store.shown.hidden.has(layer.id)),
        layerOrder([...store.shown.layers.values()], store.personal)
      )
      return userLegend(layers, bounds, (item) => {
        const { kind } = item.properties
        const switchedOn = kind === 'note' ? noteDisplay.shown() : kind !== 'status' || display.shown()
        return store.view.isThere(item) && switchedOn
      })
    })
    addLegend((map, area) => reachLegend(renderer.reaches.drawn(), groundIn(map, area)))
    void store.load()
    void store.personal.load()
    // Others' changes, as they come (docs/plans/archive/live-sync.md).
    onLive('changes', ({ last }) => void store.refresh(last))
    onLive('access', () => {
      workspace.playback.forget()
      void store.load()
    })
    onLive('ready', ({ last }) => {
      // Cut off meanwhile: your access may have changed.
      workspace.playback.forget()
      workspace.sender.tryNow()
      void store.refresh(last)
    })
  }
}

export default userlayers
