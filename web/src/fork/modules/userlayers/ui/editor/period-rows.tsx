// Fork: an item's dates on its card (model/period.ts): "From" and "Until", a row each once
// it has one or they're asked for.
import { useState } from 'react'
import { t } from '../../../../core/i18n.ts'
import { FormRow } from '../../../../ui/form.tsx'
import { type Period, hasDates, isNever } from '../../model/period.ts'
import { ActionButton } from '../buttons.tsx'
import { DateControl } from './date-control.tsx'

interface PeriodRowsProps {
  period: Period
  onChange: (changes: Period) => void
}

export function PeriodRows({ period, onChange }: PeriodRowsProps) {
  const [asked, setAsked] = useState(false)
  if (!asked && !hasDates(period))
    return (
      <FormRow label="">
        <ActionButton
          data-field="add-dates"
          title={t(
            'userlayers.dates-help',
            'When it’s there: the calendar in the toolbar shows a given moment'
          )}
          onClick={() => setAsked(true)}
        >
          {`+ ${t('userlayers.dates', 'Dates')}…`}
        </ActionButton>
      </FormRow>
    )
  return (
    <>
      <PeriodRow end="valid_from" period={period} onChange={onChange} />
      <PeriodRow end="valid_to" period={period} onChange={onChange} />
      {isNever(period) && (
        <p className="oim-ul-locked-note">
          {t('userlayers.never-there', 'It ends before it begins: it’s never there.')}
        </p>
      )}
    </>
  )
}

function PeriodRow({ end, period, onChange }: PeriodRowsProps & { end: keyof Period }) {
  const value = period[end]
  const set = (date: Date | null) => onChange({ [end]: date?.toISOString() })
  const [label, help] =
    end === 'valid_from'
      ? [t('userlayers.from', 'From'), t('userlayers.from-help', 'It’s there from then on')]
      : [t('userlayers.until', 'Until'), t('userlayers.until-help', 'It’s gone from then on')]
  return (
    <FormRow label={label} help={help} onRemove={value ? () => set(null) : undefined}>
      <DateControl date={value ? new Date(value) : null} onChange={set} field={end} />
    </FormRow>
  )
}
