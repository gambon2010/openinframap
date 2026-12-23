// Fork: a status on a map feature (model/status.ts): the feature's shape and what's
// said of it. Drawn by the status layers (map/status-layers.ts), not with the layer's
// items; it stays on its feature, one per feature in a layer (no copies of it).
import { el } from 'redom'
import { t } from '../../../core/i18n.ts'
import { statusWords } from '../model/status.ts'
import { badge } from '../map/status-badge.ts'
import { toolIcon } from '../ui/tool-icons.ts'
import { newState, stateChips, statusRows, type StatusChanges } from '../ui/status-form.ts'
import type { ItemKind } from './types.ts'

const name = () => t('userlayers.what.status', 'Status')

export const status: ItemKind = {
  id: 'status',
  noun: () => t('userlayers.kind.status', 'status'),
  what: ({ properties: p }) => (p.status ? statusWords(p.status) : name()),
  drawn: 'status',
  thumbnail: ({ properties: p }) => (p.status ? badge(p.status.state, p.status) : toolIcon('marker', 16)),
  movable: false,
  single: true,
  card: ({ properties: p }, update) => {
    const current = p.status
    if (!current) return []
    const change = (changes: StatusChanges) => update({ status: { ...current, ...changes } })
    // The lit one clicked: nothing (a status without a state is a deleted one: Delete).
    const chips = stateChips(current.state, (state) => state && change(newState(state)))
    return [chips, el('.oim-ul-form', ...statusRows(current, change))]
  }
}
