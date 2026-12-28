// Fork: "Put it back as it was here", in the right-click menus of the past: the item or
// layer is as it was then, by new changes on the layers as they are now (state/put-back.ts).
import { t } from '../../../core/i18n.ts'
import { askToConfirm } from '../../../ui/ask.tsx'
import type { MenuEntry, MenuItem } from '../../../ui/context-menu.tsx'
import { zoomToItems } from '../map/zoom.ts'
import type { UserFeature, UserLayer } from '../model/model.ts'
import { type Blocked, type Edit, type PutBack, itemPutBack, layerPutBack } from '../state/put-back.ts'
import type { Workspace } from './workspace.tsx'

/** An item of the past, on the map or in the list. */
export function pastItemMenu(ws: Workspace, feature: UserFeature, layerId: string): MenuItem[] {
  const put = itemPutBack(ws.store.layers, feature, layerId)
  return [
    { label: t('userlayers.zoom-to-item', 'Zoom to it'), run: () => zoomToItems(ws.map, [feature]) },
    putBackEntry(put, (edits) => finish(ws, edits, [feature]))
  ]
}

/** A layer of the past: its entry in the list's menu. */
export function putLayerBackEntry(ws: Workspace, layer: UserLayer): MenuEntry {
  const { store, playback } = ws
  const past = store.shown.layers
  const put = layerPutBack(store.layers, past, layer.id, playback.asDeleted(layer.id))
  return putBackEntry(put, (edits) => {
    void confirmLayer(layer, edits).then((sure) => {
      if (sure) finish(ws, edits, [...layer.features.values()])
    })
  })
}

function putBackEntry(put: PutBack, run: (edits: Edit[]) => void): MenuEntry {
  if ('blocked' in put) return { label: whyNot(put.blocked), disabled: true }
  return { label: t('userlayers.put-back', 'Put it back as it was here'), run: () => run(put.edits) }
}

function whyNot(blocked: Blocked): string {
  if (blocked === 'layer-gone')
    return t('userlayers.put-back-layer-first', 'Its layer was deleted since: put the layer back')
  if (blocked === 'closed')
    return t('userlayers.put-back-closed', "Can't be put back: locked, or not yours to change")
  return t('userlayers.put-back-same', 'It’s still as it was here')
}

/** A layer: others may have worked in it since, so what will change is said first. */
function confirmLayer(layer: UserLayer, edits: Edit[]): Promise<boolean> {
  const count = (op: Edit['op']) => edits.filter((edit) => edit.op === op).length
  return askToConfirm(
    t('userlayers.put-back-layer', 'Put the layer back'),
    t(
      'userlayers.put-back-layer-what',
      '"{{name}}" as it was here. Items brought back: {{back}}; changed back: {{changed}}; made since, deleted: {{deleted}}. Undo (Ctrl+Z) takes it back.',
      {
        name: layer.name,
        back: count('feature_create'),
        changed: count('feature_update'),
        deleted: count('feature_delete')
      }
    ),
    t('userlayers.put-back-button', 'Put it back')
  )
}

/** Back to now, where it's done, the map on what was put back. */
function finish({ timeline, store, map }: Workspace, edits: Edit[], items: UserFeature[]) {
  timeline.close()
  store.applyEdits(edits)
  zoomToItems(map, items)
}
