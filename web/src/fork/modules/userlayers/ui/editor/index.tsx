// Fork: the card of a selected My layers item, in the left details panel (the
// sidebar's inspector; docs/plans/item-card-redesign.md):
// - the title bar: its name, what it is and its layer, its lock;
// - one form, a label and a control per row: its name, its choices (identity,
//   status, condition, echelon... as dropdowns: choices.tsx), the details that matter
//   for its kind plus any filled in (fields.ts), "+ Add detail…" for the rest, notes;
// - what its kind adds, appearance, layer, duplicate / delete.
// Each change is a change of the feature (undoable, saved with Save, in the history).
// Several items' card: bulk.tsx.
import { t } from '../../../../core/i18n.ts'
import { kindOf } from '../../kinds/index.ts'
import type { FeatureProps, UserFeature, UserLayer } from '../../model/model.ts'
import { symbolKind } from '../../model/sidc.ts'
import { ToolIcon } from '../tool-icons.tsx'
import { CardFooter, CardForm, CardHeader, titlesOf } from './sections.tsx'
import type { Card, EditorActions } from './types.ts'

interface ItemCardProps {
  feature: UserFeature
  layer: UserLayer
  layers: UserLayer[]
  actions: EditorActions
}

export function ItemCard({ feature, layer, layers, actions }: ItemCardProps) {
  const card = cardOf(feature, layer, layers, actions)
  const { name, what } = titlesOf(card)
  const locked = Boolean(feature.properties.locked)
  const layerOpen = actions.canEdit(layer)
  const readOnly = locked || !layerOpen
  return (
    <div className="oim-popup-content oim-ul-editor">
      <CardHeader title={name || what} under={`${what} · ${layer.name}`}>
        {layerOpen && (
          <LockButton locked={locked} onToggle={(lock) => card.update({ locked: lock || undefined })} />
        )}
      </CardHeader>
      {readOnly && (
        <p className="oim-ul-locked-note">
          {layerOpen
            ? t('userlayers.item-locked-note', 'Locked: unlock it to change, move or delete it.')
            : t('userlayers.locked-note', 'In a locked layer: unlock it in the list to change this.')}
        </p>
      )}
      <fieldset className="oim-slot" disabled={readOnly}>
        <CardForm card={card} />
        {card.itemKind.card?.(feature, card.update, actions.setGeometry)}
      </fieldset>
      <CardFooter card={card} readOnly={readOnly} />
    </div>
  )
}

function cardOf(feature: UserFeature, layer: UserLayer, layers: UserLayer[], actions: EditorActions): Card {
  const p = feature.properties
  const itemKind = kindOf(p)
  const sidc = p.sidc ?? ''
  const military = Boolean(itemKind.military && sidc)
  const modifiers = p.modifiers ?? {}
  const update = (changes: Partial<FeatureProps>) => actions.update({ ...p, ...changes })
  const setModifier = (key: string, value: string) => {
    const next = { ...modifiers, [key]: value }
    if (!value) delete next[key]
    update({ modifiers: next, name: undefined })
  }
  return {
    feature,
    layer,
    layers,
    actions,
    p,
    update,
    itemKind,
    military,
    sidc,
    kind: military ? symbolKind(sidc) : null,
    modifiers,
    setModifier
  }
}

const LOCK_SIZE = 16

/** A padlock in the title bar, before minimise and close, locking or unlocking this
 * one item (any item, e.g. a measurement to keep as it is). */
function LockButton({ locked, onToggle }: { locked: boolean; onToggle: (locked: boolean) => void }) {
  const title = locked
    ? t('userlayers.unlock-item-title', 'Allow changes to this item again')
    : t('userlayers.lock-item-title', 'Keep this item from being changed, moved or deleted')
  return (
    <button
      type="button"
      className="oim-side-panel-button oim-ul-item-lock"
      title={title}
      aria-label={title}
      aria-pressed={locked}
      onClick={() => onToggle(!locked)}
    >
      <ToolIcon id={locked ? 'lock' : 'unlock'} size={LOCK_SIZE} />
    </button>
  )
}
