// Fork: My layers' list (outliner/index.tsx): a folder's row: its eye, name, lock,
// count, menu; layers dropped on it go in it.
import { type ReactNode, Children } from 'react'
import clsx from 'clsx'
import { t, tn } from '../../../../../core/i18n.ts'
import { EyeIcon } from '../../../../../ui/icons.tsx'
import { type UserLayer, isOwner } from '../../../model/model.ts'
import { ToolIcon } from '../../tool-icons.tsx'
import { useDropTarget } from '../drag.ts'
import { folderMenu, moveToFolder } from '../menus.tsx'
import { NameField } from '../name-field.tsx'
import type { Outliner } from '../outliner.ts'
import { IconButton, Row, RowSign } from '../widgets.tsx'
import { SIGN_SIZE } from '../constants.ts'

interface FolderRowProps {
  list: Outliner
  folder: string
  /** All its layers, those a search leaves out too. */
  layers: UserLayer[]
  /** Its layers' rows. */
  children: ReactNode
}

export function FolderRow({ list, folder, layers, children }: FolderRowProps) {
  const { store, personal } = list
  const folded = personal.data.folded.includes(folder)
  const renaming = list.editing?.kind === 'folder' && list.editing.id === folder
  // Only a layer's owner locks it: the folder's lock acts on those.
  const lockable = layers.filter((layer) => isOwner(layer) && store.view.canChangeLayer(layer))
  const allLocked = lockable.length > 0 && lockable.every((layer) => layer.style.locked)
  const drop = useDropTarget(list, {
    onLayer: (id) => {
      const layer = store.layers.get(id)
      if (layer) moveToFolder(list, layer, folder)
    }
  })
  return (
    <li className="oim-ul-folder">
      <Row
        className={clsx('oim-ul-folder-row', drop.className)}
        aria-expanded={!folded}
        title={t('userlayers.layer-row-title', 'Click: open · right-click: more')}
        menu={() => folderMenu(list, folder, layers, lockable, allLocked)}
        renaming={renaming}
        onClick={() => list.change(() => personal.toggle('folded', folder, !folded))}
        {...drop.handlers}
      >
        <FolderEye list={list} layers={layers} />
        {renaming ? (
          <NameField list={list} name={folder} />
        ) : (
          <span
            className="oim-ul-folder-label"
            onDoubleClick={() => store.view.live && list.startEditing('folder', folder)}
          >
            {`${folded ? '▸' : '▾'} 📁 ${folder}`}
          </span>
        )}
        {allLocked && (
          <RowSign title={t('userlayers.folder-locked', 'All its layers are locked')}>
            <ToolIcon id="lock" size={SIGN_SIZE} />
          </RowSign>
        )}
        <span className="oim-ul-count-badge">
          {tn('userlayers.n-layers', '{{count}} layer', '{{count}} layers', layers.length)}
        </span>
      </Row>
      {!folded && (
        <ul className="oim-ul-layers">
          {Children.count(children) ? (
            children
          ) : (
            <li className="oim-ul-hint">{t('userlayers.empty-folder', 'Empty: drag layers here.')}</li>
          )}
        </ul>
      )}
    </li>
  )
}

function FolderEye({ list: { store }, layers }: { list: Outliner; layers: UserLayer[] }) {
  const allHidden = layers.length > 0 && layers.every((layer) => store.shown.hidden.has(layer.id))
  return (
    <IconButton
      title={t('userlayers.folder-eye', 'Show or hide all its layers')}
      onClick={() => layers.forEach((layer) => store.setHidden(layer.id, !allHidden))}
    >
      <EyeIcon open={!allHidden} />
    </IconButton>
  )
}
