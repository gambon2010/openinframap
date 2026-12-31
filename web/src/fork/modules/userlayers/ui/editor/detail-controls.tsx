// Fork: an item's card (editor/index.tsx): a detail's row (model/fields.ts), its control
// by what it holds: a date, a rating, an amount with its unit, a direction, a number, a
// text. A number outside what's allowed is outlined, says why and isn't kept.
import { useState } from 'react'
import clsx from 'clsx'
import { t } from '../../../../core/i18n.ts'
import { useCommitted } from '../../../../ui/react/committed.ts'
import { fieldName, fromDtg, toDtg } from '../../model/fields.ts'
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
import { DateControl } from './date-control.tsx'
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
  if (detail.input === 'datetime') return <DtgControl {...control} />
  if (detail.input === 'rating') return <RatingControl {...control} />
  if (detail.quantity === 'angle') return <AngleControl {...props} />
  if (detail.quantity) return <AmountControl {...props} quantity={detail.quantity} />
  if (detail.input === 'number') return <NumberControl {...props} />
  return <TextField {...control} />
}

type PlainControlProps = Omit<DetailControlProps, 'detail'>

/** A date, kept as the standard's date-time group; what isn't one is shown as it is. */
function DtgControl({ value, onChange, field }: PlainControlProps) {
  return (
    <DateControl
      date={fromDtg(value)}
      onChange={(date) => onChange(date ? toDtg(date) : '')}
      field={field}
      otherwise={value || undefined}
    />
  )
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

interface NumberControlProps extends PlainControlProps {
  /** What it may be. */
  detail: AllowedRange
}

/** A plain number (a quantity). */
export function NumberControl({ detail, value, onChange, field }: NumberControlProps) {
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
