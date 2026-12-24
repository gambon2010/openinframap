// Fork: an item's card (editor/index.tsx): the controls its form is built from. Every
// row is a label and its control, the control filling the rest, a × at the end of
// the details that can be removed, a tooltip on each label saying what it is. Dates,
// ratings and amounts with a unit: detail-controls.tsx.
import type { ReactNode } from 'react'
import { t } from '../../../../core/i18n.ts'
import { openContextMenuFor } from '../../../../ui/context-menu.tsx'
import { useCommitted } from '../../../../ui/react/committed.ts'
import { identityOptions } from '../../model/labels.ts'
import { IdentityIcon } from '../identity-icons.tsx'

/** A choice of a dropdown: its value, what it says, whether it can't be chosen. */
export type Option = [value: string, label: string, disabled?: boolean]

interface FormRowProps {
  label: string
  /** Its label's tooltip. */
  help?: string
  /** Its ×, when it can be removed. */
  onRemove?: () => void
  /** Its control. */
  children: ReactNode
}

/** A row of the card's form. */
export function FormRow({ label, help, onRemove, children }: FormRowProps) {
  const remove = t('userlayers.remove-detail', 'Remove')
  return (
    <div className="oim-ul-detail">
      <span className="oim-ul-detail-name" title={help}>
        {label}
      </span>
      {children}
      {onRemove ? (
        <button
          type="button"
          className="oim-ul-row-remove"
          title={remove}
          aria-label={remove}
          onClick={onRemove}
        >
          ×
        </button>
      ) : (
        <span />
      )}
    </div>
  )
}

interface ControlProps {
  value: string
  onChange: (value: string) => void
  /** What it sets: how the control is found on the card (data-field). */
  field: string
}

interface SelectProps extends ControlProps {
  options: Option[]
  title?: string
  className?: string
  disabled?: boolean
}

export function Select({ options, value, onChange, field, ...select }: SelectProps) {
  return (
    <select data-field={field} value={value} onChange={(event) => onChange(event.target.value)} {...select}>
      {options.map(([each, label, disabled]) => (
        <option key={each} value={each} disabled={disabled}>
          {label}
        </option>
      ))}
    </select>
  )
}

interface PromptSelectProps extends Omit<SelectProps, 'value'> {
  prompt: string
}

/** A dropdown whose first line says what it's for and chooses nothing. */
export function PromptSelect({ prompt, options, onChange, ...select }: PromptSelectProps) {
  return (
    <Select
      options={[['', prompt], ...options]}
      value=""
      onChange={(value) => value && onChange(value)}
      {...select}
    />
  )
}

interface TextFieldProps extends ControlProps {
  placeholder?: string
}

/** A text, kept (trimmed) once given. */
export function TextField({ value, onChange, field, placeholder }: TextFieldProps) {
  const input = useCommitted<HTMLInputElement>(value, (text) => onChange(text.trim()))
  return <input type="text" data-field={field} placeholder={placeholder} defaultValue={value} ref={input} />
}

/** The same, of several lines. */
export function NoteField({ value, onChange, field }: ControlProps) {
  const input = useCommitted<HTMLTextAreaElement>(value, (text) => onChange(text.trim()))
  return <textarea rows={2} data-field={field} defaultValue={value} ref={input} />
}

const FRAME_SIZE = 16

interface IdentityChoiceProps extends ControlProps {
  /** Said for no value: several different ones. */
  unchosen?: string
}

/** An identity chosen as from a dropdown, each with its frame (a dropdown's lines
 * can't hold pictures): a button showing the one chosen, opening the list of them. */
export function IdentityChoice({ value, onChange, field, unchosen = '' }: IdentityChoiceProps) {
  const options = identityOptions()
  const chosen = options.find(([code]) => code === value)
  const choices = options.map(([code, label]) => ({
    label,
    icon: <IdentityIcon code={code} size={FRAME_SIZE} />,
    disabled: code === value,
    run: () => onChange(code)
  }))
  return (
    <button
      type="button"
      className="oim-ul-choice"
      data-field={field}
      aria-haspopup="menu"
      onClick={(event) => openContextMenuFor(event.currentTarget, choices)}
    >
      {chosen && <IdentityIcon code={chosen[0]} size={FRAME_SIZE} />}
      <span>{chosen ? chosen[1] : unchosen}</span>
      <span className="oim-ul-choice-arrow">▾</span>
    </button>
  )
}
