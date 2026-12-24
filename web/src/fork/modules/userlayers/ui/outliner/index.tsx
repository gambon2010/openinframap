// Fork: the outliner of My layers (the sidebar's list, docs/plans/my-layers-v3.md):
// folders (optional, one level) holding layers, layers holding items. Items show
// their symbol and what matters at a glance; a search box (items, and layers and
// folders by name) and filters (Filter: chips) narrow the list. A layer's and a
// folder's actions are in their right-click menu (ui/context-menu.tsx); items are
// dragged onto another layer to move them, layers above or below another to reorder
// them (the top one is drawn on top) and onto a folder to put them in it. Names are
// typed in place (double-click, or Rename). Folders, the order, which layers are open
// and which folders folded are yours (state/personal.ts): others sharing a layer
// order and file it their own way. Rows can be reached with Tab; Enter opens or
// selects; the Menu key or Shift+F10 opens a row's menu. The buttons under the list
// (new layer, folder, import, export): footer.tsx.
//
// What the list keeps: outliner.ts; what it shows: tree.ts; the rest: rows/ (item,
// layer, folder), menus.tsx, editing.ts, drag.ts, widgets.tsx.
import { useEffect } from 'react'
import clsx from 'clsx'
import { t } from '../../../../core/i18n.ts'
import { graphicsLibrary, graphicsReady } from '../../graphics/graphics.ts'
import { useDropTarget } from './drag.ts'
import { FilterButton, FilterChips } from './footer.tsx'
import { moveToFolder } from './menus.tsx'
import type { Outliner } from './outliner.ts'
import { FolderRow } from './rows/folder.tsx'
import { LayerRow } from './rows/layer.tsx'
import { type FolderBranch, listTree } from './tree.ts'

export function OutlinerList({ list }: { list: Outliner }) {
  const search = t('userlayers.outline-search', 'Search your layers…')
  return (
    <div className={clsx('oim-ul-outliner', list.draggingLayer && 'oim-ul-dragging-layer')}>
      <div className="oim-ul-search-row">
        <input
          type="search"
          className="oim-ul-outline-search"
          placeholder={search}
          aria-label={search}
          value={list.query}
          onChange={(event) => list.change(() => (list.query = event.target.value))}
        />
        <FilterButton list={list} />
      </div>
      {list.filtersOpen && <FilterChips list={list} />}
      <Tree list={list} />
    </div>
  )
}

function Tree({ list }: { list: Outliner }) {
  const { store, past, searching } = list
  const branches = listTree(list)
  useGraphicsNames(list)
  if (!store.layers.size)
    return (
      <p className="oim-ul-hint">
        {t(
          'userlayers.no-layers',
          'No layer yet: pick a tool in the toolbar above the map, a layer is made for you.'
        )}
      </p>
    )
  if (searching && !branches.length)
    return <p className="oim-ul-hint">{t('userlayers.no-match', 'Nothing matches.')}</p>
  const anyInFolder = [...store.layers.values()].some((layer) => list.folderOf(layer))
  return (
    <ul className={clsx('oim-ul-tree', past && 'oim-ul-readonly')}>
      {branches.map((branch) => (
        <Branch key={branch.folder ?? ''} list={list} branch={branch} />
      ))}
      {anyInFolder && <DropOutRow list={list} />}
    </ul>
  )
}

/** A folder with its layers, or the layers in none. */
function Branch({ list, branch }: { list: Outliner; branch: FolderBranch }) {
  const rows = branch.shown.map((each) => <LayerRow key={each.layer.id} list={list} branch={each} />)
  if (!branch.folder) return rows
  return (
    <FolderRow list={list} folder={branch.folder} layers={branch.layers}>
      {rows}
    </FolderRow>
  )
}

/** Where a dragged layer is dropped to take it out of its folder (it shows while one is
 * dragged). */
function DropOutRow({ list }: { list: Outliner }) {
  const drop = useDropTarget(list, {
    onLayer: (id) => {
      const layer = list.store.layers.get(id)
      if (layer) moveToFolder(list, layer, null)
    }
  })
  return (
    <li className={clsx('oim-ul-drop-out', drop.className)} {...drop.handlers}>
      {t('userlayers.drop-out', 'Drop a layer here to take it out of its folder')}
    </li>
  )
}

/** A graphic's name may come from the renderer (a type the catalogue no longer lists):
 * once it has loaded, the list is drawn again. */
function useGraphicsNames(list: Outliner) {
  const layers = [...list.store.layers.values()]
  const hasGraphics = layers.some((layer) =>
    [...layer.features.values()].some((item) => item.properties.kind === 'graphic')
  )
  useEffect(() => {
    if (hasGraphics && !graphicsReady()) void graphicsLibrary().then(() => list.actions.update())
  }, [hasGraphics, list])
}
