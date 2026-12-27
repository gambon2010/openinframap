// Fork: the directory's filters, the kinds of rows they're made of: typed, picked,
// between two dates, a tick box.
import { useEffect, useState } from 'react'
import clsx from 'clsx'
import { t } from '../../core/i18n.ts'
import { FormRow } from '../../ui/form.tsx'
import { useCommitted } from '../../ui/react/committed.ts'
import { type FilterName, codesOf, readPeriod, spanOf, spanText } from './filters.ts'
import { type Offered, Picker } from './picker.tsx'
import type { Directory } from './state.ts'
import { usePause } from './use-pause.ts'

const TYPING_PAUSE_MS = 500

export interface RowProps {
  directory: Directory
  filter: FilterName
  label: string
  help?: string
}

interface TypedRowProps extends RowProps {
  placeholder: string
  /** Fewer letters aren't searched yet. */
  shortest: number
}

/** A text searched as it's typed, once typing pauses. */
export function TypedRow({ directory, filter, label, help, placeholder, shortest }: TypedRowProps) {
  const value = directory.filters[filter] ?? ''
  const [text, setText] = useState(value)
  const settled = usePause(text, TYPING_PAUSE_MS)
  useEffect(() => {
    const words = settled.trim()
    if (!words || words.length >= shortest) directory.set(filter, words)
  }, [directory, filter, settled, shortest])
  return (
    <FormRow label={label} help={help}>
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
    </FormRow>
  )
}

interface PickedRowProps extends RowProps {
  placeholder: string
  offer: (typed: string) => Promise<Offered[]>
}

export function PickedRow({ directory, filter, label, help, placeholder, offer }: PickedRowProps) {
  const picked = codesOf(directory.filters[filter]).map((code) => ({
    code,
    label: directory.names.get(code) ?? code
  }))
  return (
    <FormRow label={label} help={help}>
      <Picker
        label={label}
        placeholder={placeholder}
        picked={picked}
        offer={offer}
        onPick={({ code, label }) => directory.add(filter, code, label)}
        onRemove={(code) => directory.remove(filter, code)}
      />
    </FormRow>
  )
}

/** Between two years or months, either left open. */
export function PeriodRow({ directory, filter, label, help }: RowProps) {
  const [from, to] = spanOf(directory.filters[filter])
  return (
    <FormRow label={label} help={help}>
      <span className="oim-directory-span">
        <PeriodField
          label={t('directory.from', '{{what}}, from', { what: label })}
          value={from}
          onChange={(start) => directory.set(filter, spanText(start, to))}
        />
        –
        <PeriodField
          label={t('directory.to', '{{what}}, to', { what: label })}
          value={to}
          onChange={(end) => directory.set(filter, spanText(from, end))}
        />
      </span>
    </FormRow>
  )
}

interface PeriodFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
}

function PeriodField({ label, value, onChange }: PeriodFieldProps) {
  const [wrong, setWrong] = useState(false)
  const field = useCommitted<HTMLInputElement>(value, (typed) => {
    const period = readPeriod(typed)
    setWrong(period === null)
    if (period !== null) onChange(period)
  })
  return (
    <input
      type="text"
      ref={field}
      defaultValue={value}
      aria-label={label}
      aria-invalid={wrong}
      className={clsx(wrong && 'oim-form-invalid')}
      placeholder={t('directory.year', 'year')}
      title={
        wrong
          ? t('directory.period-wrong', 'A year (1959) or a month (03/1959)')
          : t('directory.period-help', 'A year (1959) or a month (03/1959), both ends included')
      }
    />
  )
}

export function TickRow({ directory, filter, label, help }: RowProps) {
  return (
    <FormRow label={label} help={help}>
      <input
        type="checkbox"
        aria-label={label}
        checked={directory.filters[filter] === '1'}
        onChange={(event) => directory.set(filter, event.target.checked ? '1' : '')}
      />
    </FormRow>
  )
}
