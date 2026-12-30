// Fork: a note on a map feature (model/notes.ts): the feature's shape and what you wrote
// about it. Drawn by the note layers (map/note-layers.ts), not with the layer's items; it
// stays on its feature, one per feature in a layer (no copies of it). Its words are the
// card's own Notes.
import { t } from '../../../core/i18n.ts'
import { NoteBadge } from '../ui/note-badge.tsx'
import type { ItemKind } from './types.ts'

export const note: ItemKind = {
  id: 'note',
  noun: () => t('userlayers.kind.note', 'note'),
  what: () => t('userlayers.what.note', 'Note'),
  drawn: 'note',
  thumbnail: () => <NoteBadge />,
  movable: false,
  single: true
}
