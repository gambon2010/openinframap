// Fork: a filter taking several values, each picked by typing some of it (an activity, a
// town): the ones picked in a row, each with its ×, then the field and what it offers
// under it. The keys and what's said to screen readers are downshift's.
import { useEffect, useState } from 'react'
import { useCombobox } from 'downshift'
import clsx from 'clsx'
import { t } from '../../core/i18n.ts'
import { usePause } from './use-pause.ts'

export interface Offered {
  code: string
  label: string
  /** What tells it from another of the same name. */
  more?: string
}

interface PickerProps {
  label: string
  placeholder: string
  picked: Offered[]
  /** What to offer for what's typed ('': nothing yet). Always the same function. */
  offer: (typed: string) => Promise<Offered[]>
  onPick: (offered: Offered) => void
  onRemove: (code: string) => void
}

const TYPING_PAUSE_MS = 200

export function Picker({ label, placeholder, picked, offer, onPick, onRemove }: PickerProps) {
  const [typed, setTyped] = useState('')
  const offered = useOffered(offer, typed)
  const left = offered.filter(({ code }) => !picked.some((each) => each.code === code))
  const { isOpen, getMenuProps, getInputProps, getItemProps, highlightedIndex } = useCombobox({
    items: left,
    itemToString: (item) => item?.label ?? '',
    inputValue: typed,
    selectedItem: null,
    defaultHighlightedIndex: 0,
    onInputValueChange: ({ inputValue }) => setTyped(inputValue),
    onSelectedItemChange: ({ selectedItem }) => {
      if (selectedItem) onPick(selectedItem)
    },
    // Once one is picked, the field is empty for the next.
    stateReducer: (_, { changes }) => (changes.selectedItem ? { ...changes, inputValue: '' } : changes)
  })
  return (
    <div className="oim-picker">
      {picked.length > 0 && (
        <div className="oim-chips">
          {picked.map((each) => (
            <PickedChip key={each.code} picked={each} onRemove={onRemove} />
          ))}
        </div>
      )}
      <input {...getInputProps({ placeholder, 'aria-label': label })} />
      <ul
        {...getMenuProps({ 'aria-label': label })}
        className={clsx(isOpen && left.length > 0 && 'oim-open')}
      >
        {isOpen &&
          left.map((item, index) => (
            <li
              key={item.code}
              className={clsx(index === highlightedIndex && 'oim-pointed')}
              {...getItemProps({ item, index })}
            >
              {item.label} {item.more && <small>{item.more}</small>}
            </li>
          ))}
      </ul>
    </div>
  )
}

function PickedChip({ picked, onRemove }: { picked: Offered; onRemove: (code: string) => void }) {
  const remove = t('directory.remove', 'Remove {{name}}', { name: picked.label })
  return (
    <button
      type="button"
      className="oim-chip oim-on"
      title={remove}
      aria-label={remove}
      onClick={() => onRemove(picked.code)}
    >
      {picked.label} ×
    </button>
  )
}

/** What's offered for what's typed, once typing pauses; an answer to something typed
 * before is ignored. */
function useOffered(offer: PickerProps['offer'], typed: string): Offered[] {
  const asked = usePause(typed, TYPING_PAUSE_MS)
  const [offered, setOffered] = useState<Offered[]>([])
  useEffect(() => {
    let wanted = true
    void offer(asked).then((found) => {
      if (wanted) setOffered(found)
    })
    return () => {
      wanted = false
    }
  }, [offer, asked])
  return offered
}
