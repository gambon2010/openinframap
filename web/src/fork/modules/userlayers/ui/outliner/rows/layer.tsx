// Fork: My layers' list (outliner/index.tsx): a layer's row and its items, by group
// (folding), the first ITEMS_SHOWN of a long one.
import { Fragment } from 'react'
import clsx from 'clsx'
import { t, tn } from '../../../../../core/i18n.ts'
import { ComputersIcon, EyeIcon } from '../../../../../ui/icons.tsx'
import { type UserLayer, isOwner } from '../../../model/model.ts'
import { ActionButton } from '../../buttons.tsx'
import { ToolIcon } from '../../tool-icons.tsx'
import { ITEM_GROUPS, SIGN_SIZE } from '../constants.ts'
import { dragLayer, moveItemInto, placeLayer, useDropTarget } from '../drag.ts'
import { layerMenu, pastLayerMenu } from '../menus.tsx'
import { NameField } from '../name-field.tsx'
import type { Outliner } from '../outliner.ts'
import type { LayerBranch } from '../tree.ts'
import { IconButton, Row, RowSign } from '../widgets.tsx'
import { ItemRow } from './item.tsx'

interface LayerRowProps {
  list: Outliner
  branch: LayerBranch
}

export function LayerRow({ list, branch }: LayerRowProps) {
  const { layer, open } = branch
  const { store, personal } = list
  const hidden = store.shown.hidden.has(layer.id)
  const active = store.view.live && layer.id === store.activeLayer
  const renaming = list.editing?.kind === 'layer' && list.editing.id === layer.id
  const toggle = () => personal.toggle('expanded', layer.id, !personal.data.expanded.includes(layer.id))
  // An item dropped on it moves into it; a layer goes just above or below it, in its folder.
  const drop = useDropTarget(list, {
    onItem: (id) => moveItemInto(list, id, layer),
    onLayer: (id, before) => placeLayer(list, id, layer, before),
    between: true
  })
  return (
    <li className={clsx('oim-ul-layer', hidden && 'hidden')}>
      <Row
        className={clsx('oim-ul-layer-row', active && 'active', drop.className)}
        draggable={store.view.live && !renaming}
        aria-expanded={open}
        title={t('userlayers.layer-row-title', 'Click: open · right-click: more')}
        menu={() => (list.inPast ? pastLayerMenu(list, layer) : layerMenu(list, layer))}
        renaming={renaming}
        onClick={() => list.change(toggle)}
        {...dragLayer(list, layer.id)}
        {...drop.handlers}
      >
        <IconButton
          title={hidden ? t('userlayers.show', 'Show on the map') : t('userlayers.hide', 'Hide from the map')}
          onClick={() => store.setHidden(layer.id, !hidden)}
        >
          <EyeIcon open={!hidden} />
        </IconButton>
        {renaming ? (
          <NameField list={list} name={layer.name} />
        ) : (
          <LayerLabel list={list} layer={layer} open={open} />
        )}
        <LayerSigns layer={layer} owner={store.layers.get(layer.id)?.owner} active={active} />
        <span className="oim-ul-count-badge">
          {list.searching ? `${branch.matching}/${layer.features.size}` : layer.features.size}
        </span>
      </Row>
      {open && <LayerItems list={list} branch={branch} />}
    </li>
  )
}

function LayerLabel({ list, layer, open }: { list: Outliner; layer: UserLayer; open: boolean }) {
  const changeable = list.store.view.canChangeLayer(layer)
  return (
    <span
      className="oim-ul-layer-label"
      title={changeable ? t('userlayers.rename-hint', 'Double-click to rename') : undefined}
      onDoubleClick={() => changeable && list.startEditing('layer', layer.id)}
    >
      {`${open ? '▾' : '▸'} ${layer.name}`}
    </span>
  )
}

/** Whose it is, locked, drawn into. */
function LayerSigns({ layer, owner, active }: { layer: UserLayer; owner?: string | null; active: boolean }) {
  return (
    <>
      {layer.received && <ReceivedTag from={layer.received} />}
      {!isOwner(layer) && <SharedTag layer={layer} owner={owner ?? '?'} />}
      {layer.style.locked && (
        <RowSign title={t('userlayers.locked-layer', 'Locked: no changes to its items')}>
          <ToolIcon id="lock" size={SIGN_SIZE} />
        </RowSign>
      )}
      {active && (
        <RowSign className="oim-ul-active-tag" title={t('userlayers.active', 'You draw into this layer')}>
          ✎
        </RowSign>
      )}
    </>
  )
}

/** Another computer's layer: which one's, and whether it can be changed here. */
function ReceivedTag({ from }: { from: NonNullable<UserLayer['received']> }) {
  return (
    <RowSign
      title={
        from.read_only
          ? t('userlayers.received-view', 'From {{name}}, to view only', { name: from.computer })
          : t('userlayers.received-modify', 'Shared with {{name}}: changed on both', { name: from.computer })
      }
    >
      <ComputersIcon size={SIGN_SIZE} />
    </RowSign>
  )
}

/** Someone else's layer: whose it is, and whether you may change it. */
function SharedTag({ layer, owner }: { layer: UserLayer; owner: string }) {
  const viewOnly = layer.access === 'view'
  return (
    <span
      className="oim-ul-shared-tag"
      title={
        viewOnly
          ? t('userlayers.shared-view', "{{owner}}'s, shared with you to view", { owner })
          : t('userlayers.shared-modify', "{{owner}}'s, shared with you to change", { owner })
      }
    >
      {viewOnly ? '👁' : '👥'}
    </span>
  )
}

/** A layer's items by group (groups.ts), each group folding; then "Show the other…". */
function LayerItems({ list, branch }: LayerRowProps) {
  const { layer, groups, notShown } = branch
  return (
    <ul className="oim-ul-items">
      {!groups.length && (
        <li className="oim-ul-hint">
          {list.searching
            ? t('userlayers.no-match', 'Nothing matches.')
            : t('userlayers.empty-layer', 'Nothing in it yet.')}
        </li>
      )}
      {groups.map((group) => (
        <Fragment key={group.key}>
          <GroupRow list={list} group={group} />
          {group.items.map((item) => (
            <ItemRow key={item.id} list={list} item={item} layer={layer} />
          ))}
        </Fragment>
      ))}
      {notShown > 0 && (
        <li className="oim-ul-more">
          <ActionButton onClick={() => list.change(() => list.showAll.add(layer.id))}>
            {tn('userlayers.show-more', 'Show the other item', 'Show the other {{count}} items', notShown)}
          </ActionButton>
        </li>
      )}
    </ul>
  )
}

interface GroupRowProps {
  list: Outliner
  group: LayerBranch['groups'][number]
}

/** A group's heading in a layer: its name and count; a click folds it (yours). */
function GroupRow({ list, group: { key, group, count, folded } }: GroupRowProps) {
  const label = ITEM_GROUPS.find(([each]) => each === group)?.[1] ?? group
  return (
    <Row
      as="li"
      className="oim-ul-item-group"
      aria-expanded={!folded}
      onClick={() => list.change(() => list.personal.toggle('foldedGroups', key, !folded))}
    >
      <span className="oim-ul-item-group-label">
        {`${folded ? '▸' : '▾'} ${t(`userlayers.item-group.${group}`, label)}`}
      </span>
      <span className="oim-ul-count-badge">{count}</span>
    </Row>
  )
}
