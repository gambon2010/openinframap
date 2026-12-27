// Fork: items of yours that can't be saved where they are (their layer was deleted, or
// isn't yours to change any more): a copy in a layer of yours is offered, else they'd go
// without a word.
import { t, tn } from '../../../core/i18n.ts'
import { askToConfirm } from '../../../ui/ask.tsx'
import type { Store } from '../state/store.ts'

export async function offerCopy(store: Store) {
  if (!store.lost.length) return
  const items = store.lost
  store.lost = []
  const copy = await askToConfirm(
    t('userlayers.lost', "Can't be saved"),
    tn(
      'userlayers.lost-items',
      "The layer of an item you were changing was deleted, or isn't shared with you to modify any more. Keep your item in a new layer of yours?",
      "The layer of {{count}} items you were changing was deleted, or isn't shared with you to modify any more. Keep your items in a new layer of yours?",
      items.length
    ),
    t('userlayers.lost-keep', 'Keep them'),
    t('userlayers.lost-leave', 'Let them go')
  )
  if (copy) store.importLayer(t('userlayers.lost-layer', 'Kept from another layer'), items)
}
