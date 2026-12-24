// Fork: My layers' list (index.tsx): a layer's or folder's name typed in place
// (name-field.tsx); a new folder.
import { t } from '../../../../core/i18n.ts'
import { folderNames } from './menus.tsx'
import type { Outliner } from './outliner.ts'
import type { Editing } from './types.ts'

/** A name nobody uses yet: "New folder", "New folder 2"... */
export function freeName(base: string, taken: string[]): string {
  if (!taken.includes(base)) return base
  let n = 2
  while (taken.includes(`${base} ${n}`)) n++
  return `${base} ${n}`
}

/** Start typing a layer's or folder's name in place. */
export function startEditing(list: Outliner, kind: Editing['kind'], id: string) {
  list.editing = { kind, id }
  // A folder being renamed is open.
  if (kind === 'folder') list.personal.toggle('folded', id, false)
  list.actions.update()
}

/** "+ New folder": shown at once, empty, its name ready to type. */
export function newFolder(list: Outliner) {
  const name = freeName(t('userlayers.new-folder-name', 'New folder'), folderNames(list))
  list.personal.toggle('empty', name, true)
  startEditing(list, 'folder', name)
}

/** The name typed, given (null: left as it was). */
export function finishEditing(list: Outliner, typed: string | null) {
  const { editing } = list
  if (!editing) return
  list.editing = null
  const name = typed?.trim()
  if (name !== undefined) {
    if (editing.kind === 'layer') renameLayer(list, editing.id, name)
    else renameFolder(list, editing.id, name)
  }
  list.actions.update()
}

function renameLayer({ store }: Outliner, id: string, name: string) {
  const layer = store.layers.get(id)
  if (layer && name && name !== layer.name) store.updateLayer(id, { name })
}

/** Its layers go with it (an empty name: out of any folder). */
function renameFolder(list: Outliner, folder: string, name: string) {
  if (name === folder) return
  const { store, personal } = list
  const layers = [...store.layers.values()].filter((layer) => list.folderOf(layer) === folder)
  personal.toggle('empty', folder, false)
  if (!layers.length && name) personal.toggle('empty', name, true)
  for (const layer of layers) personal.setFolder(layer.id, name || null)
}
