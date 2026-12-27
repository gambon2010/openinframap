// Fork: what a form is built from (My layers' item card, the directory's filters): every
// row is a label and its control, the control filling the rest, a × at the end of what
// can be removed, a tooltip on each label saying what it is.
import type { ReactNode } from 'react'
import { t } from '../core/i18n.ts'
import { useCommitted } from './react/committed.ts'
import './form.css'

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

/** A row of a form. */
export function FormRow({ label, help, onRemove, children }: FormRowProps) {
  const remove = t('form.remove', 'Remove')
  return (
    <div className="oim-form-row">
      <span className="oim-form-label" title={help}>
        {label}
      </span>
      {children}
      {onRemove ? (
        <button
          type="button"
          className="oim-form-remove"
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

export interface ControlProps {
  value: string
  onChange: (value: string) => void
  /** What it sets: how the control is found on the card (data-field). */
  field: string
}

interface SelectProps extends ControlProps {
  options: Option[]
  'aria-label'?: string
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
