// Fork: a status's form (model/status.ts): its state, whether it's confirmed, when it
// was seen. The same on the feature's details (status-details.tsx) and on the item's
// card (kinds/status.tsx).
import { t } from '../../../core/i18n.ts'
import { Chip } from '../../../ui/chip.tsx'
import { fromDtg, toDtg } from '../model/fields.ts'
import { STATES } from '../model/status.constants.ts'
import { stateName } from '../model/status.ts'
import type { FeatureStatus, StatusState } from '../model/status.types.ts'
import { FormRow } from './editor/controls.tsx'
import { DateControl } from './editor/detail-controls.tsx'
import { StatusBadge } from './status-badge.tsx'

/** What a form changes of a status (what it's about stays). */
export type StatusChanges = Partial<Pick<FeatureStatus, 'state' | 'unconfirmed' | 'seen_at'>>

interface StateChipsProps {
  /** The one said, lit. */
  current: StatusState | undefined
  /** The one clicked; null for the lit one (taken off). */
  onPick: (state: StatusState | null) => void
}

export function StateChips({ current, onPick }: StateChipsProps) {
  return (
    <div className="oim-chips oim-ul-states">
      {STATES.map((state) => (
        <Chip
          key={state}
          on={state === current}
          data-field={`state:${state}`}
          onToggle={(on) => onPick(on ? state : null)}
        >
          <StatusBadge state={state} />
          {stateName(state)}
        </Chip>
      ))}
    </div>
  )
}

/** A new state picked: seen now. */
export function newState(state: StatusState): StatusChanges {
  return { state, seen_at: new Date().toISOString() }
}

interface StatusRowsProps {
  status: FeatureStatus
  onChange: (changes: StatusChanges) => void
}

/** Confirmed or not, and when it was seen: a row each. */
export function StatusRows({ status, onChange }: StatusRowsProps) {
  // As an item's other dates: in words, an input once clicked, "Now" beside it.
  const seenAt = (dtg: string) => {
    const date = fromDtg(dtg)
    // Emptied: the time it had stays.
    if (date) onChange({ seen_at: date.toISOString() })
  }
  return (
    <>
      <FormRow
        label={t('userlayers.status.unconfirmed', 'Not confirmed')}
        help={t(
          'userlayers.status.unconfirmed-help',
          'A report nobody has checked: dashed on the map, with a "?"'
        )}
      >
        <input
          type="checkbox"
          data-field="unconfirmed"
          checked={Boolean(status.unconfirmed)}
          onChange={(event) => onChange({ unconfirmed: event.target.checked || undefined })}
        />
      </FormRow>
      <FormRow label={t('userlayers.status.seen-at', 'Seen at')}>
        <DateControl value={toDtg(new Date(status.seen_at))} onChange={seenAt} field="seen_at" />
      </FormRow>
    </>
  )
}
