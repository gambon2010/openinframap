// Fork: a date on a card: in words ("30 Oct 12:00 · 2 h ago"), turned into its input when
// clicked and back into words when left; "Now" beside it.
import { useState } from 'react'
import { t } from '../../../../core/i18n.ts'
import { useCommitted } from '../../../../ui/react/committed.ts'
import { dateText } from '../../model/fields.ts'
import { ActionButton } from '../buttons.tsx'

interface DateControlProps {
  date: Date | null
  /** Null: emptied. */
  onChange: (date: Date | null) => void
  /** Its data-field. */
  field: string
  /** What it says when it isn't a date. */
  otherwise?: string
}

export function DateControl({ date, onChange, field, otherwise = '—' }: DateControlProps) {
  const [editing, setEditing] = useState(false)
  return (
    <span className="oim-ul-control">
      {editing ? (
        <DateInput date={date} onChange={onChange} onLeave={() => setEditing(false)} />
      ) : (
        <button
          type="button"
          className="oim-ul-detail-value"
          title={t('userlayers.edit', 'Change')}
          data-field={field}
          onClick={() => setEditing(true)}
        >
          {date ? dateText(date) : otherwise}
        </button>
      )}
      <ActionButton onClick={() => onChange(new Date())}>{t('userlayers.now', 'Now')}</ActionButton>
    </span>
  )
}

interface DateInputProps extends Pick<DateControlProps, 'date' | 'onChange'> {
  onLeave: () => void
}

function DateInput({ date, onChange, onLeave }: DateInputProps) {
  const shown = date ? inputValue(date) : ''
  const input = useCommitted<HTMLInputElement>(shown, (text) => onChange(text ? new Date(text) : null))
  return <input type="datetime-local" autoFocus defaultValue={shown} ref={input} onBlur={onLeave} />
}

const MS_PER_MINUTE = 60_000
/** "2026-10-30T12:00": what a datetime-local input takes. */
const INPUT_LENGTH = 16

/** A datetime-local input's value (local time) for a date. */
export function inputValue(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * MS_PER_MINUTE)
  return local.toISOString().slice(0, INPUT_LENGTH)
}
