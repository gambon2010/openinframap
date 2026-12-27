// Fork: an item's card (editor/index.tsx): a detail's row (model/fields.ts), its control
// by what it holds: a date, a rating, an amount with its unit, a direction, a number, a
// text. A number outside what's allowed is outlined, says why and isn't kept.
import { useState } from 'react'
import clsx from 'clsx'
import { t } from '../../../../core/i18n.ts'
import { useCommitted } from '../../../../ui/react/committed.ts'
import { displayValue, fieldName, fromDtg, toDtg } from '../../model/fields.ts'
import type { Field } from '../../model/fields.types.ts'
import { UNITS } from '../../model/units.constants.ts'
import {
  angleFrom,
  angleIn,
  joinValue,
  lastUnit,
  rangeProblem,
  rememberUnit,
  splitValue
} from '../../model/units.ts'
import type { AllowedRange, Quantity, RangeProblem, Unit } from '../../model/units.types.ts'
import { ActionButton } from '../buttons.tsx'
import { FormRow, type Option, Select, TextField } from '../../../../ui/form.tsx'

/** A plain number's "unit": the number itself. */
const PLAIN: Unit = { symbol: '', factor: 1 }

interface DetailRowProps {
  field: Field
  value: string
  onChange: (value: string) => void
  /** Whether it has a ×. */
  removable: boolean
}

/** One detail's row: its name, its control, a × when `removable`. */
export function DetailRow({ field, value, onChange, removable }: DetailRowProps) {
  return (
    <FormRow label={fieldName(field)} help={field.help} onRemove={removable ? () => onChange('') : undefined}>
      <DetailControl
        detail={field}
        value={value.trim()}
        onChange={onChange}
        field={`${field.key}:${field.label}`}
      />
    </FormRow>
  )
}

interface DetailControlProps {
  detail: Field
  value: string
  onChange: (value: string) => void
  /** Its data-field. */
  field: string
}

function DetailControl(props: DetailControlProps) {
  const { detail, ...control } = props
  if (detail.input === 'datetime') return <DateControl {...control} />
  if (detail.input === 'rating') return <RatingControl {...control} />
  if (detail.quantity === 'angle') return <AngleControl {...props} />
  if (detail.quantity) return <AmountControl {...props} quantity={detail.quantity} />
  if (detail.input === 'number') return <NumberControl {...props} />
  return <TextField {...control} />
}

type PlainControlProps = Omit<DetailControlProps, 'detail'>

/** A date: in words ("30 Oct 12:00Z"), turned into its input when clicked and back
 * into words when left; "Now" beside it. */
export function DateControl({ value, onChange, field }: PlainControlProps) {
  const [editing, setEditing] = useState(false)
  return (
    <span className="oim-ul-control">
      {editing ? (
        <DateInput value={value} onChange={onChange} onLeave={() => setEditing(false)} />
      ) : (
        <button
          type="button"
          className="oim-ul-detail-value"
          title={t('userlayers.edit', 'Change')}
          data-field={field}
          onClick={() => setEditing(true)}
        >
          {value ? displayValue('W', value) : '—'}
        </button>
      )}
      <ActionButton onClick={() => onChange(toDtg(new Date()))}>{t('userlayers.now', 'Now')}</ActionButton>
    </span>
  )
}

interface DateInputProps {
  value: string
  onChange: (value: string) => void
  onLeave: () => void
}

function DateInput({ value, onChange, onLeave }: DateInputProps) {
  const shown = dtgToInput(value)
  const input = useCommitted<HTMLInputElement>(shown, (text) => onChange(text ? toDtg(new Date(text)) : ''))
  return <input type="datetime-local" autoFocus defaultValue={shown} ref={input} onBlur={onLeave} />
}

const MS_PER_MINUTE = 60_000
/** "2026-10-30T12:00": what a datetime-local input takes. */
const INPUT_LENGTH = 16

/** A datetime-local input's value (local time) for a DTG. */
function dtgToInput(dtg: string): string {
  const date = dtg ? fromDtg(dtg) : null
  if (!date) return ''
  const local = new Date(date.getTime() - date.getTimezoneOffset() * MS_PER_MINUTE)
  return local.toISOString().slice(0, INPUT_LENGTH)
}

/** The choices of half a rating, nothing first. */
function ratingOptions(marks: string): Option[] {
  return [['', '–'], ...[...marks].map((mark): Option => [mark, mark])]
}
const RELIABILITY = ratingOptions('ABCDEF')
const CREDIBILITY = ratingOptions('123456')

/** A source's rating: its reliability (A–F) and the information's credibility (1–6). */
function RatingControl({ value, onChange, field }: PlainControlProps) {
  const [reliability = '', credibility = ''] = value
  return (
    <span className="oim-ul-control">
      <Select
        options={RELIABILITY}
        value={reliability}
        onChange={(letter) => onChange(letter ? letter + credibility : '')}
        field={`${field}:r`}
      />
      <Select
        options={CREDIBILITY}
        value={credibility}
        onChange={(digit) => onChange((reliability || 'F') + digit)}
        field={`${field}:c`}
      />
    </span>
  )
}

/** A plain number (a quantity). */
function NumberControl({ detail, value, onChange, field }: DetailControlProps) {
  const range = useRange(detail, PLAIN, value)
  return (
    <RangedInput
      type="number"
      range={range}
      text={value}
      onGiven={(text) => range.keep(text, () => onChange(text.trim()))}
      field={field}
    />
  )
}

/** A speed, distance or altitude: the amount, and its unit beside it, kept together
 * as written ("30 kn"). */
function AmountControl(props: DetailControlProps & { quantity: Quantity }) {
  const { detail, quantity, value, onChange, field } = props
  const split = value ? splitValue(value, quantity) : { amount: '', unit: lastUnit(detail.key, quantity) }
  // The unit chosen before there's an amount to keep it with.
  const [chosen, setChosen] = useState<{ value: string; unit: Unit } | null>(null)
  const unit = chosen?.value === value ? chosen.unit : split.unit
  const range = useRange(detail, unit, value)
  const text = range.refused ?? split.amount
  const choose = (next: Unit) => {
    setChosen({ value, unit: next })
    rememberUnit(detail.key, next)
    if (text.trim()) range.keep(text, () => onChange(joinValue(text, next)), next)
  }
  return (
    <span className="oim-ul-control">
      <RangedInput
        type={detail.input === 'number' ? 'number' : 'text'}
        range={range}
        text={text}
        onGiven={(typed) => range.keep(typed, () => onChange(joinValue(typed, unit)))}
        field={field}
      />
      {/* The number stays as typed: a speed's unit is part of its label. */}
      <UnitSelect
        quantity={quantity}
        unit={unit}
        onChoose={choose}
        field={field}
        title={t('userlayers.unit-no-conversion', "Changing the unit doesn't convert the number.")}
      />
    </span>
  )
}

/** A direction: kept in degrees (it turns the symbol's arrow), shown in the unit
 * chosen beside it. */
function AngleControl({ detail, value, onChange, field }: DetailControlProps) {
  const [unit, setUnit] = useState(() => lastUnit(detail.key, 'angle'))
  const range = useRange(detail, unit, value)
  const degrees = value === '' ? NaN : Number(value)
  const shown = Number.isNaN(degrees) ? '' : String(angleIn(degrees, unit))
  const inDegrees = (text: string) => (text.trim() ? String(angleFrom(Number(text), unit)) : '')
  const choose = (next: Unit) => {
    setUnit(next)
    range.forget()
    rememberUnit(detail.key, next)
  }
  return (
    <span className="oim-ul-control">
      <RangedInput
        type="number"
        range={range}
        text={range.refused ?? shown}
        onGiven={(text) => range.keep(text, () => onChange(inDegrees(text)))}
        field={field}
      />
      <UnitSelect quantity="angle" unit={unit} onChoose={choose} field={field} />
    </span>
  )
}

interface UnitSelectProps {
  quantity: Quantity
  unit: Unit
  onChoose: (unit: Unit) => void
  field: string
  title?: string
}

function UnitSelect({ quantity, unit, onChoose, field, title }: UnitSelectProps) {
  const units = UNITS[quantity]
  return (
    <Select
      options={units.map(({ symbol }): Option => [symbol, symbol])}
      value={unit.symbol}
      onChange={(symbol) => onChoose(units.find((u) => u.symbol === symbol) ?? units[0])}
      field={`${field}:unit`}
      title={title}
    />
  )
}

/** What a number may be, in the unit shown, and what was typed outside it. */
interface Range {
  min?: number
  max?: number
  /** Typed and not kept (null: nothing), and why. */
  refused: string | null
  problem: string
  /** Keeps a typed text if it's allowed (in another unit than the one shown, if
   * given); otherwise remembers it as refused. */
  keep: (text: string, keep: () => void, inUnit?: Unit) => void
  /** Forgets what was refused. */
  forget: () => void
}

/** Checks what's typed against what's allowed; what was refused is forgotten once the
 * value kept (`value`) changes. */
function useRange(allowed: AllowedRange, unit: Unit, value: string): Range {
  const [refusal, setRefusal] = useState<{ value: string; text: string; problem: string } | null>(null)
  const current = refusal?.value === value ? refusal : null
  return {
    min: allowed.min === undefined ? undefined : allowed.min / unit.factor,
    max: allowed.max === undefined ? undefined : allowed.max / unit.factor,
    refused: current?.text ?? null,
    problem: current?.problem ?? '',
    keep: (text, keep, inUnit = unit) => {
      const problem = rangeProblem(text, inUnit, allowed)
      setRefusal(problem && { value, text, problem: problemText(problem, allowed, inUnit) })
      if (!problem) keep()
    },
    forget: () => setRefusal(null)
  }
}

interface RangedInputProps {
  type: 'number' | 'text'
  range: Range
  text: string
  onGiven: (text: string) => void
  field: string
}

function RangedInput({ type, range, text, onGiven, field }: RangedInputProps) {
  const input = useCommitted<HTMLInputElement>(text, onGiven)
  return (
    <input
      type={type}
      data-field={field}
      // The browser's own limits: its arrows stop there.
      min={range.min}
      max={range.max}
      className={clsx(range.problem && 'oim-form-invalid')}
      title={range.problem}
      defaultValue={text}
      ref={input}
    />
  )
}

function problemText(problem: RangeProblem, range: AllowedRange, unit: Unit): string {
  const inUnit = (value: number) => `${Math.round((value / unit.factor) * 10) / 10} ${unit.symbol}`.trim()
  if (problem === 'not-a-number') return t('userlayers.not-a-number', 'Not a number')
  if (problem === 'too-low')
    return t('userlayers.too-low', 'At least {{min}}', { min: inUnit(range.min ?? 0) })
  return t('userlayers.too-high', 'At most {{max}}', { max: inUnit(range.max ?? 0) })
}
