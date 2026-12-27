// Fork: My layers' list (outliner/index.tsx): an item's row: its picture, name and
// details; click, Ctrl-click, Shift-click a range.
import type { MouseEvent } from 'react'
import clsx from 'clsx'
import { t } from '../../../../../core/i18n.ts'
import { kindOf } from '../../../kinds/index.ts'
import { featureLabelParts } from '../../../model/labels.ts'
import type { UserFeature, UserLayer } from '../../../model/model.ts'
import { ToolIcon } from '../../tool-icons.tsx'
import { SIGN_SIZE } from '../constants.ts'
import { dragItem } from '../drag.ts'
import type { Outliner } from '../outliner.ts'
import { itemsUpTo } from '../tree.ts'
import { Row } from '../widgets.tsx'

interface ItemRowProps {
  list: Outliner
  item: UserFeature
  layer: UserLayer
}

export function ItemRow({ list, item, layer }: ItemRowProps) {
  const { store, actions } = list
  const { name, what, detail } = featureLabelParts(item)
  const selected = actions.selection().includes(item.id)
  // Click: this one. Ctrl / Cmd-click: add or take out. Shift-click: everything
  // shown between the last item clicked and this one, added.
  const click = (event: MouseEvent) => {
    if (event.shiftKey) {
      actions.selectMore(itemsUpTo(list, item.id))
      return
    }
    list.setAnchor(item.id)
    actions.select(item, event.ctrlKey || event.metaKey)
  }
  return (
    <Row
      as="li"
      className={clsx('oim-ul-item', selected && 'oim-on', !store.view.isThere(item) && 'oim-ul-away')}
      draggable={store.view.canEditItem(layer, item)}
      aria-selected={selected}
      title={t(
        'userlayers.item-title',
        'Click: select · Ctrl-click: add · Shift-click: all down to here · drag onto a layer: move'
      )}
      menu={() => actions.itemMenu(item, layer.id)}
      onClick={click}
      {...dragItem(item.id)}
    >
      <span className="oim-ul-thumb">{kindOf(item.properties).thumbnail(item)}</span>
      <span className="oim-ul-item-text">
        <span className="oim-ul-item-name">{name || what}</span>
        <small>{name ? [what, detail].filter(Boolean).join(' · ') : detail}</small>
      </span>
      {item.properties.locked && (
        <span className="oim-ul-item-locked" title={t('userlayers.item-locked', 'Locked')}>
          <ToolIcon id="lock" size={SIGN_SIZE} />
        </span>
      )}
      {store.isFeatureInConflict(item.id) && (
        <span
          className="oim-ul-conflict-tag"
          title={t(
            'userlayers.in-conflict',
            'In conflict with someone else’s change: see the conflict window'
          )}
        >
          ⚠
        </span>
      )}
    </Row>
  )
}
