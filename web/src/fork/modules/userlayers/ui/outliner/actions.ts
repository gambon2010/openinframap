// Fork: My layers' list (index.tsx): what it asks the workspace to do.
import { mapScale } from '../../../../core/geo.ts'
import { download, importFile } from '../../io/files.ts'
import { zoomToItems } from '../../map/zoom.ts'
import { putLayerBackEntry } from '../put-back.ts'
import { openComputers } from '../computers.tsx'
import type { Workspace } from '../workspace.tsx'
import type { OutlinerActions } from './types.ts'

export function outlinerActions(ws: Workspace): OutlinerActions {
  const { store, tools, map } = ws
  return {
    update: () => ws.update(),
    select: (feature, add) => {
      if (store.view.live) {
        if (add) tools.toggle(feature.id)
        else tools.select(feature.id)
      }
      if (!add) zoomToItems(map, [feature])
    },
    selectMore: (ids) => {
      if (!store.view.live) return
      const current = tools.selection()
      tools.selectAll([...current, ...ids.filter((id) => !current.includes(id))])
    },
    selection: () => tools.selection(),
    newLayer: (folder) => ws.newLayer(folder),
    exportLayers: (layers, format) => download(layers, format),
    importFile: () => void importFile(store, map),
    offers: () => ws.toCheck.offers,
    openComputers: () => openComputers(ws),
    zoomToLayer: (layer) => zoomToItems(map, [...layer.features.values()]),
    // The map draws the layers in the list's order.
    reordered: () => store.notify(),
    itemMenu: (feature, layerId) => ws.itemMenu?.(feature, layerId) ?? [],
    putBackEntry: (layer) => putLayerBackEntry(ws, layer),
    mapScale: () => mapScale(map.getZoom(), map.getCenter().lat)
  }
}
