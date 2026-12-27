// Fork: an item's card (editor/index.tsx): its parts: the title bar and the form (its
// name, its choices, its details, "+ Add detail…", notes, how it looks), the footer.
import type { ReactNode } from 'react'
import { t } from '../../../../core/i18n.ts'
import { useCommitted } from '../../../../ui/react/committed.ts'
import { DEFAULT_FIELDS } from '../../model/fields.constants.ts'
import { addableFields, cardFields, fieldName, toDtg } from '../../model/fields.ts'
import { DEFAULT_COLOR, type UserLayer } from '../../model/model.ts'
import { ActionButton } from '../buttons.tsx'
import { ChoiceRows } from './choices.tsx'
import { FormRow, NoteField, type Option, PromptSelect, Select, TextField } from '../../../../ui/form.tsx'
import { DetailRow } from './detail-controls.tsx'
import { PeriodRows } from './period-rows.tsx'
import type { Card } from './types.ts'

const DEFAULT_WIDTH = 3
const MAX_WIDTH = 12

/** The title bar, as every details panel's. */
export function CardHeader({
  title,
  under,
  children
}: {
  title: string
  under: string
  children?: ReactNode
}) {
  return (
    <div className="oim-popup-header oim-ul-card-header">
      <div className="oim-ul-card-titles">
        <h3>{title}</h3>
        <h4>{under}</h4>
      </div>
      {children}
    </div>
  )
}

/** What an item is, and its name (empty without one). */
export function titlesOf({ feature, p, itemKind, military, modifiers }: Card): {
  name: string
  what: string
} {
  const what =
    itemKind.drawn === 'copy'
      ? t('userlayers.copy-of', 'Copy of a map feature ({{layer}})', { layer: p.copy?.layer })
      : itemKind.what(feature)
  return { what, name: ((military ? modifiers['T'] : p.name) ?? '').trim() }
}

/** The form: one row each, every control the same width. */
export function CardForm({ card }: { card: Card }) {
  return (
    <div className="oim-form">
      <NameRow card={card} />
      <ChoiceRows card={card} />
      <DetailRows card={card} />
      <AddDetailRow card={card} />
      <PeriodRows period={card.p} onChange={card.update} />
      <NotesRow card={card} />
      <LookRows card={card} />
    </div>
  )
}

function NameRow({ card }: { card: Card }) {
  const { update, military, setModifier } = card
  const rename = (name: string) => (military ? setModifier('T', name) : update({ name: name || undefined }))
  const help = military
    ? t(
        'userlayers.name-help-military',
        'Its unique designation ("2nd Bn", "OBJ LION"), written beside it on the map'
      )
    : t('userlayers.name-help', 'Its name, in the list and on the map')
  return (
    <FormRow label={t('userlayers.name', 'Name')} help={help}>
      <TextField
        value={titlesOf(card).name}
        onChange={rename}
        field="title"
        placeholder={military ? t('userlayers.f.T', 'Unique designation') : ''}
      />
    </FormRow>
  )
}

/** The details for its kind and any filled in (the name has its own row); the ones
 * added can be removed, the kind's own only emptied. */
function DetailRows({ card }: { card: Card }) {
  const { military, kind, modifiers, setModifier } = card
  if (!military || !kind) return null
  const own = new Set(DEFAULT_FIELDS[kind])
  return cardFields(kind, modifiers)
    .filter((field) => field.key !== 'T')
    .map((field) => {
      const value = modifiers[field.key] ?? ''
      return (
        <DetailRow
          key={field.key}
          field={field}
          value={value}
          onChange={(next) => setModifier(field.key, next)}
          removable={!own.has(field.key) || value.trim() !== ''}
        />
      )
    })
}

/** "+ Add detail…": the details it doesn't show yet, in the order of the card; the
 * one chosen appears, ready to fill in. */
function AddDetailRow({ card }: { card: Card }) {
  const { military, kind, modifiers, update } = card
  if (!military || !kind) return null
  const fields = addableFields(kind, modifiers)
  if (!fields.length) return null
  const add = (key: string) => {
    const field = fields.find((f) => f.key === key)
    // A blank value makes the row appear, ready to fill in.
    const blank = field?.input === 'datetime' ? toDtg(new Date()) : ' '
    update({ modifiers: { ...modifiers, [key]: blank }, name: undefined })
  }
  return (
    <FormRow label="">
      <PromptSelect
        prompt={`+ ${t('userlayers.add-detail', 'Add detail')}…`}
        options={fields.map((field): Option => [field.key, fieldName(field)])}
        onChange={add}
        field="add-detail"
        className="oim-ul-add-detail"
      />
    </FormRow>
  )
}

function NotesRow({ card }: { card: Card }) {
  const { p, update } = card
  return (
    <FormRow
      label={t('userlayers.notes', 'Notes')}
      help={t('userlayers.notes-help', 'Your notes: in this card only, never written on the map')}
    >
      <NoteField
        value={p.notes ?? ''}
        onChange={(notes) => update({ notes: notes || undefined })}
        field="notes"
      />
    </FormRow>
  )
}

/** How it looks, as rows of the form: its size, its colour, its line width. */
function LookRows({ card }: { card: Card }) {
  const { feature, p, itemKind } = card
  const isPoint = feature.geometry.type === 'Point'
  return (
    <>
      {itemKind.sized && isPoint && <SizeRow card={card} />}
      {itemKind.coloured?.(p) && <ColourRow card={card} />}
      {itemKind.lineWidth && !isPoint && <WidthRow card={card} />}
    </>
  )
}

/** Its size as a percentage (changed on the map: Shift + scroll, or its handle), and a
 * reset to the normal size. */
function SizeRow({ card: { p, update } }: { card: Card }) {
  const size = p.size ?? 1
  return (
    <FormRow
      label={t('userlayers.size', 'Size')}
      help={t('userlayers.size-help', 'Change it on the map: Shift + scroll over it, or drag its handle')}
    >
      <span className="oim-ul-control">
        <span>{`${Math.round(size * 100)} %`}</span>
        <ActionButton data-field="size" disabled={size === 1} onClick={() => update({ size: 1 })}>
          {t('userlayers.reset-size', 'Reset size')}
        </ActionButton>
      </span>
    </FormRow>
  )
}

function ColourRow({ card: { p, update } }: { card: Card }) {
  const colour = p.color ?? DEFAULT_COLOR
  const input = useCommitted<HTMLInputElement>(colour, (color) => update({ color }))
  return (
    <FormRow label={t('userlayers.color', 'Colour')}>
      <input type="color" data-field="color" defaultValue={colour} ref={input} />
    </FormRow>
  )
}

function WidthRow({ card: { p, update } }: { card: Card }) {
  const width = String(p.width ?? DEFAULT_WIDTH)
  const input = useCommitted<HTMLInputElement>(width, (text) => update({ width: Number(text) }))
  return (
    <FormRow label={t('userlayers.width', 'Line width')}>
      <input
        type="range"
        data-field="width"
        min={1}
        max={MAX_WIDTH}
        step={1}
        defaultValue={width}
        ref={input}
      />
    </FormRow>
  )
}

/** The footer: its layer, duplicate, delete, done (which works on a locked item too). */
export function CardFooter({ card, readOnly }: { card: Card; readOnly: boolean }) {
  const { layer, layers, actions, itemKind } = card
  const layerOption = (each: UserLayer): Option => {
    // Nothing goes into a layer that can't be changed (locked).
    const closed = !actions.canEdit(each) && each.id !== layer.id
    return closed
      ? [each.id, t('userlayers.locked-option', '{{name}} (locked)', { name: each.name }), true]
      : [each.id, each.name]
  }
  return (
    <div className="oim-ul-card-footer">
      <fieldset className="oim-slot" disabled={readOnly}>
        <Select
          options={layers.map(layerOption)}
          value={layer.id}
          onChange={actions.moveTo}
          field="layer"
          title={t('userlayers.f.layer', 'Layer')}
        />
        {!itemKind.single && (
          <ActionButton onClick={actions.duplicate}>{t('userlayers.duplicate', 'Duplicate')}</ActionButton>
        )}
        <ActionButton onClick={actions.remove}>{t('userlayers.delete', 'Delete')}</ActionButton>
      </fieldset>
      <ActionButton primary onClick={actions.done}>
        {t('userlayers.deselect', 'Done')}
      </ActionButton>
    </div>
  )
}
