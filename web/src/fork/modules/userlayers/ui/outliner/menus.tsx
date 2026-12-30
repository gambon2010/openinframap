// Fork: My layers' list (index.tsx): the right-click menus of layers and folders, and
// what they do: folders, export.
import { askToConfirm } from '../../../../ui/ask.tsx'
import { openSymbolScale } from '../symbol-scale.tsx'
import { LIST_ICON, ToolIcon } from '../tool-icons.tsx'
import { scaleLabel } from '../../map/scale.ts'
import { t, tn } from '../../../../core/i18n.ts'
import { type UserLayer, isOwner } from '../../model/model.ts'
import { openSharing } from '../sharing.tsx'
import type { MenuEntry, MenuItem } from '../../../../ui/context-menu.tsx'
import { FORMATS } from './constants.ts'
import { freeName, startEditing } from './editing.ts'
import type { Outliner } from './outliner.ts'

/** The file formats, each downloading the layers given. */
export function exportEntries(list: Outliner, layers: () => UserLayer[]): MenuEntry[] {
  return FORMATS.map(([format, label]) => ({
    label,
    run: () => list.actions.exportLayers(layers(), format)
  }))
}

/** The folders there are, sorted. */
export function folderNames(list: Outliner): string[] {
  const names = new Set(list.personal.data.empty)
  for (const l of list.store.layers.values()) {
    const folder = list.folderOf(l)
    if (folder) names.add(folder)
  }
  return [...names].sort((a, b) => a.localeCompare(b))
}

/** Put a layer in a folder (null: in none): for you only, nothing to save. */
export function moveToFolder(list: Outliner, layer: UserLayer, folder: string | null) {
  if (list.folderOf(layer) === folder) return
  list.personal.setFolder(layer.id, folder)
  list.actions.update()
  list.actions.reordered()
}

/** "Move to folder": the folders there are, a new one, or out of its folder. */
function folderEntries(list: Outliner, layer: UserLayer): MenuEntry[] {
  const current = list.folderOf(layer)
  return [
    ...folderNames(list)
      .filter((f) => f !== current)
      .map((f) => ({ label: `📁 ${f}`, run: () => moveToFolder(list, layer, f) })),
    {
      label: `+ ${t('userlayers.new-folder-dots', 'New folder…')}`,
      run: () => {
        const name = freeName(t('userlayers.new-folder-name', 'New folder'), folderNames(list))
        moveToFolder(list, layer, name)
        startEditing(list, 'folder', name)
      }
    },
    ...(current
      ? [
          {
            label: t('userlayers.out-of-folder', 'Out of the folder'),
            run: () => moveToFolder(list, layer, null)
          }
        ]
      : [])
  ]
}

/** A layer's right-click menu: draw into it, zoom, rename, lock, share, folder,
 * export, delete. */
export function layerMenu(list: Outliner, layer: UserLayer): MenuItem[] {
  const store = list.store
  const owner = isOwner(layer)
  const changeable = store.view.canChangeLayer(layer)
  const locked = Boolean(layer.style.locked)
  const items: MenuItem[] = []
  if (changeable) {
    items.push({
      label: t('userlayers.draw-here', 'Draw into this layer'),
      run: () => store.setActive(layer.id),
      disabled: layer.id === store.activeLayer
    })
  } else if (layer.received?.read_only) {
    const { computer } = layer.received
    items.push({
      heading: t('userlayers.computer-view-only', 'From {{name}}, to view only', { name: computer })
    })
  } else items.push({ heading: t('userlayers.view-only', 'Shared with you to view only') })
  items.push(...zoomEntries(list, layer))
  if (changeable)
    items.push({ label: t('userlayers.rename', 'Rename'), run: () => startEditing(list, 'layer', layer.id) })
  // Only its owner locks or unlocks it.
  if (owner && changeable)
    items.push({
      label: locked
        ? t('userlayers.unlock', 'Unlock')
        : t('userlayers.lock', 'Lock (no changes to its items)'),
      icon: <ToolIcon id={locked ? 'unlock' : 'lock'} size={LIST_ICON} />,
      run: () => store.updateLayer(layer.id, { style: { ...layer.style, locked: !locked || undefined } })
    })
  if (changeable) items.push(...scaleEntries(list, layer))
  if (owner && layer.access !== undefined)
    items.push({ label: t('userlayers.share', 'Share…'), run: () => openSharing(layer) })
  // Your own folders: even a layer you may only view goes in one.
  items.push({
    label: t('userlayers.move-to-folder-menu', 'Move to folder'),
    entries: folderEntries(list, layer)
  })
  items.push({ label: t('userlayers.export-as', 'Export as'), entries: exportEntries(list, () => [layer]) })
  if (owner) {
    items.push('separator', {
      label: t('userlayers.delete', 'Delete'),
      danger: true,
      run: () => {
        const message = tn(
          'userlayers.delete-layer',
          'Delete the layer "{{name}}" and its item?',
          'Delete the layer "{{name}}" and its {{count}} items?',
          layer.features.size,
          { name: layer.name }
        )
        void askToConfirm(
          t('userlayers.delete-layer-title', 'Delete layer'),
          message,
          t('userlayers.delete', 'Delete')
        ).then((yes) => yes && store.deleteLayer(layer.id))
      }
    })
  }
  return items
}

/** A layer of the past: nothing to change there, but it can be put back. */
export function pastLayerMenu(list: Outliner, layer: UserLayer): MenuItem[] {
  return [
    ...zoomEntries(list, layer),
    { label: t('userlayers.export-as', 'Export as'), entries: exportEntries(list, () => [layer]) },
    'separator',
    list.actions.putBackEntry(layer)
  ]
}

function zoomEntries(list: Outliner, layer: UserLayer): MenuItem[] {
  if (!layer.features.size) return []
  const label = t('userlayers.zoom-to-layer', 'Zoom to its items')
  return [{ label, run: () => list.actions.zoomToLayer(layer) }]
}

/** Its symbols drawn to scale: the slider of steps (ui/symbol-scale.tsx), turning it
 * on at the step nearest the map's scale now; once on, an entry turning it off too. */
function scaleEntries(list: Outliner, layer: UserLayer): MenuItem[] {
  const scale = layer.style.symbolScale
  const slider: MenuItem = {
    label:
      scale === undefined
        ? t('userlayers.scale-on', 'Symbols to scale (smaller zoomed out)…')
        : t('userlayers.scale-change', 'Symbol scale: {{scale}}…', { scale: scaleLabel(scale) }),
    run: () => openSymbolScale(list.store, layer, list.actions.mapScale())
  }
  if (scale === undefined) return [slider]
  const off: MenuItem = {
    label: t('userlayers.scale-off', 'Symbols: same size at every zoom'),
    run: () => list.store.updateLayer(layer.id, { style: { ...layer.style, symbolScale: undefined } })
  }
  return [slider, off]
}

/** A folder's right-click menu: a new layer in it, rename, lock, export, remove. */
export function folderMenu(
  list: Outliner,
  folder: string,
  layers: UserLayer[],
  lockable: UserLayer[],
  allLocked: boolean
): MenuItem[] {
  const store = list.store
  const live = store.view.live
  const items: MenuItem[] = []
  if (live) {
    items.push(
      {
        label: t('userlayers.folder-new-layer', 'New layer in this folder'),
        run: () => list.actions.newLayer(folder)
      },
      { label: t('userlayers.rename', 'Rename'), run: () => startEditing(list, 'folder', folder) }
    )
  }
  // Only a layer's owner locks it: the folder's lock acts on those.
  if (lockable.length)
    items.push({
      label: allLocked
        ? t('userlayers.folder-unlock', 'Unlock its layers')
        : t('userlayers.folder-lock', 'Lock its layers (yours)'),
      run: () =>
        lockable.forEach((l) =>
          store.updateLayer(l.id, { style: { ...l.style, locked: !allLocked || undefined } })
        )
    })
  if (layers.length)
    items.push({ label: t('userlayers.export-as', 'Export as'), entries: exportEntries(list, () => layers) })
  if (live)
    items.push('separator', {
      label: t('userlayers.remove-folder', 'Remove the folder (its layers stay)'),
      run: () => {
        list.personal.toggle('empty', folder, false)
        for (const l of layers) list.personal.setFolder(l.id, null)
        list.actions.update()
        list.actions.reordered()
      }
    })
  return items
}
