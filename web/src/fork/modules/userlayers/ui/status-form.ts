// Fork: a status's form (model/status.ts): its state, whether it's confirmed, when it
// was seen. The same on the feature's details (status-details.ts) and on the item's
// card (kinds/status.ts).
import { el } from 'redom'
import { t } from '../../../core/i18n.ts'
import { toggleChip } from '../../../ui/chip.ts'
import { STATES } from '../model/status.constants.ts'
import { stateName } from '../model/status.ts'
import type { FeatureStatus, StatusState } from '../model/status.types.ts'
import { badge } from '../map/status-badge.ts'
import { fromDtg, toDtg } from '../model/fields.ts'
import { dateControl, formRow } from './editor/controls.ts'

/** What a form changes of a status (what it's about stays). */
export type StatusChanges = Partial<Pick<FeatureStatus, 'state' | 'unconfirmed' | 'seen_at'>>

/** The states as chips, the one said lit; `picked` gets the one clicked, null for the
 * lit one (taken off). */
export function stateChips(
  current: StatusState | undefined,
  picked: (state: StatusState | null) => void
): HTMLElement {
  const chips = STATES.map((state) => {
    const chip = toggleChip(stateName(state), state === current, (on) => picked(on ? state : null))
    chip.prepend(badge(state))
    chip.dataset.field = `state:${state}`
    return chip
  })
  return el('.oim-chips.oim-ul-states', chips)
}

/** A new state picked: seen now. */
export function newState(state: StatusState): StatusChanges {
  return { state, seen_at: new Date().toISOString() }
}

/** Confirmed or not, and when it was seen: a row each. */
export function statusRows(status: FeatureStatus, change: (changes: StatusChanges) => void): HTMLElement[] {
  const unconfirmed = el('input', {
    type: 'checkbox',
    checked: Boolean(status.unconfirmed),
    'data-field': 'unconfirmed'
  }) as HTMLInputElement
  unconfirmed.onchange = () => change({ unconfirmed: unconfirmed.checked || undefined })
  return [
    formRow(
      t('userlayers.status.unconfirmed', 'Not confirmed'),
      unconfirmed,
      undefined,
      t('userlayers.status.unconfirmed-help', 'A report nobody has checked: dashed on the map, with a "?"')
    ),
    formRow(t('userlayers.status.seen-at', 'Seen at'), seenAtControl(status.seen_at, change))
  ]
}

/** As an item's other dates: in words, an input once clicked, "Now" beside it. */
function seenAtControl(seenAt: string, change: (changes: StatusChanges) => void): HTMLElement {
  const picked = (dtg: string) => {
    const date = fromDtg(dtg)
    // Emptied: the time it had stays.
    if (date) change({ seen_at: date.toISOString() })
  }
  return dateControl(toDtg(new Date(seenAt)), picked, 'seen_at')
}
