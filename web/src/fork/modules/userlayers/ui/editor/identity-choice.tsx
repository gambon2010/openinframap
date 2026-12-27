// Fork: an item's card (editor/index.tsx): the identity's control, a dropdown with
// pictures. The form's others: ui/form.tsx; dates, ratings and amounts with a unit:
// detail-controls.tsx.
import { openContextMenuFor } from '../../../../ui/context-menu.tsx'
import type { ControlProps } from '../../../../ui/form.tsx'
import { identityOptions } from '../../model/labels.ts'
import { IdentityIcon } from '../identity-icons.tsx'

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
