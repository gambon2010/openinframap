// Fork: My layers' list (index.tsx): what it shows, worked out from the layers, the
// search, the filters and what's open: folders holding layers, layers holding groups of
// items (pure).
import type { UserFeature, UserLayer } from '../../model/model.ts'
import { ITEMS_SHOWN } from './constants.ts'
import { matches, textMatches } from './filter.ts'
import { groupItems } from './groups.ts'
import { byFolder, sortLayers } from './order.ts'
import type { Outliner } from './outliner.ts'
import type { ItemGroup } from './types.ts'

/** A folder (null: the layers in none), all its layers, and those shown. */
export interface FolderBranch {
  folder: string | null
  layers: UserLayer[]
  shown: LayerBranch[]
}

export interface LayerBranch {
  layer: UserLayer
  open: boolean
  /** How many of its items match. */
  matching: number
  groups: GroupBranch[]
  /** How many are left out of a long layer. */
  notShown: number
}

interface GroupBranch {
  /** What it's remembered by when folded. */
  key: string
  group: ItemGroup
  count: number
  folded: boolean
  /** The items shown. */
  items: UserFeature[]
}

/** The folders and layers, each layer with its items (filtered by the search and chips). */
export function listTree(list: Outliner): FolderBranch[] {
  const { past, searching, personal } = list
  const emptyFolders = past || searching ? [] : personal.data.empty
  const layers = sortLayers([...(past ?? list.store.layers).values()], personal.data.order)
  const branches = byFolder(layers, emptyFolders, (layer) => list.folderOf(layer)).map(
    ([folder, inFolder]): FolderBranch => ({
      folder,
      layers: inFolder,
      shown: shownLayers(list, folder, inFolder)
    })
  )
  // A folder nothing in matches isn't shown; one with no layer yet is.
  return branches.filter(({ layers: inFolder, shown }) => shown.length || (!inFolder.length && !searching))
}

function shownLayers(list: Outliner, folder: string | null, layers: UserLayer[]): LayerBranch[] {
  const named = (name: string | null) => Boolean(name && list.query.trim() && textMatches(name, list.query))
  // A folder whose name matches the search: all its layers.
  const wholeFolder = named(folder)
  const branches: LayerBranch[] = []
  for (const layer of layers) {
    // A layer whose name matches: all its items (the chips still apply).
    const whole = wholeFolder || named(layer.name)
    const query = whole ? '' : list.query
    const items = [...layer.features.values()].filter((item) => matches(item, query, list.filters))
    if (items.length || whole || !list.searching) branches.push(layerBranch(list, layer, items))
  }
  return branches
}

/** A layer's items by group; the first ITEMS_SHOWN of a long one (folded groups don't
 * count). */
function layerBranch(list: Outliner, layer: UserLayer, items: UserFeature[]): LayerBranch {
  const { expanded, foldedGroups } = list.personal.data
  const open = list.searching || expanded.includes(layer.id)
  let room = list.showAll.has(layer.id) ? Infinity : ITEMS_SHOWN
  let notShown = 0
  const groups = open ? groupItems(items) : []
  const branches = groups.map(([group, inGroup]): GroupBranch => {
    const key = `${layer.id}/${group}`
    // Searching: every group open, to show what matches.
    const folded = !list.searching && foldedGroups.includes(key)
    const shown = folded ? [] : inGroup.slice(0, room)
    room -= shown.length
    if (!folded) notShown += inGroup.length - shown.length
    return { key, group, count: inGroup.length, folded, items: shown }
  })
  return { layer, open, matching: items.length, groups: branches, notShown }
}

/** The items shown from the last one clicked (else the main selected one) to `id`. */
export function itemsUpTo(list: Outliner, id: string): string[] {
  const shown = shownItems(list)
  const from = list.anchor && shown.includes(list.anchor) ? list.anchor : list.actions.selection()[0]
  const [a, b] = [shown.indexOf(from), shown.indexOf(id)]
  if (a < 0 || b < 0) return [id]
  return shown.slice(Math.min(a, b), Math.max(a, b) + 1)
}

/** The items in the list, in the order shown (not those of a folded folder). */
function shownItems(list: Outliner): string[] {
  const { folded } = list.personal.data
  const open = listTree(list).filter(({ folder }) => !folder || !folded.includes(folder))
  const groups = open.flatMap(({ shown }) => shown).flatMap((branch) => branch.groups)
  return groups.flatMap(({ items }) => items).map((item) => item.id)
}
