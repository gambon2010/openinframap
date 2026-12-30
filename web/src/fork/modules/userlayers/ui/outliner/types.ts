// Fork: My layers' list (index.tsx): its filters, what it asks the workspace
// to do, and a name being typed in place.
import type { MenuEntry, MenuItem } from '../../../../ui/context-menu.tsx'
import type { UserFeature, UserLayer } from '../../model/model.ts'
import type { Format } from '../../io/formats.ts'

export type Filter = 'hostile' | 'friend' | 'planned' | 'units' | 'graphics' | 'pictures'

export interface OutlinerActions {
  update: () => void
  /** One item (and the map goes to it), or added to / taken out of the selection. */
  select: (feature: UserFeature, add: boolean) => void
  /** Add these to the selection (Shift-click: a range of the list). */
  selectMore: (ids: string[]) => void
  /** Everything selected, the main one first. */
  selection: () => string[]
  newLayer: (folder?: string) => void
  /** Download layers as a file (io/files.ts). */
  exportLayers: (layers: UserLayer[], format: Format) => void
  /** Choose a file: a new layer with its items. */
  importFile: () => void
  /** The linked computers' window (ui/computers.tsx). */
  openComputers: () => void
  /** Layers other computers would like to share. */
  offers: () => number
  /** Move the map to show all of a layer's items. */
  zoomToLayer: (layer: UserLayer) => void
  /** The layers' order changed: the map draws them again. */
  reordered: () => void
  /** The map's scale now (1:n: a layer's symbols to scale start on the step nearest). */
  mapScale: () => number
  /** A layer of the past put back as it was (ui/put-back.ts). */
  putBackEntry: (layer: UserLayer) => MenuEntry
  /** An item's right-click menu (map/item-menu.tsx: the map's too). */
  itemMenu: (feature: UserFeature, layerId: string) => MenuItem[]
}

/** A name being typed in place. */
export interface Editing {
  kind: 'layer' | 'folder'
  /** The layer's id, or the folder's name. */
  id: string
}

/** The groups a layer's items are shown in (groups.ts). */
export type ItemGroup =
  | 'friendly-units'
  | 'hostile-units'
  | 'other-units'
  | 'friendly-graphics'
  | 'hostile-graphics'
  | 'other-graphics'
  | 'measurements'
  | 'drawings'
  | 'pictures'
  | 'buildings'
  | 'copies'
  | 'statuses'
  | 'notes'
