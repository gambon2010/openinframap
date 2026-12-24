// Fork: My layers' list (index.tsx): the text field a layer's or folder's name is typed
// in, in place of the name: Enter or leaving it gives it, Escape leaves it as it was.
import { type KeyboardEvent, type SyntheticEvent, useEffect, useRef } from 'react'
import { t } from '../../../../core/i18n.ts'
import { finishEditing } from './editing.ts'
import type { Outliner } from './outliner.ts'

export function NameField({ list, name }: { list: Outliner; name: string }) {
  const field = useRef<HTMLInputElement>(null)
  // Selected: typing replaces it.
  useEffect(() => {
    field.current?.focus()
    field.current?.select()
  }, [])
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation()
    if (event.key === 'Enter') finishEditing(list, event.currentTarget.value)
    else if (event.key === 'Escape') finishEditing(list, null)
  }
  // The row it's in opens, and is dragged.
  const only = (event: SyntheticEvent) => event.stopPropagation()
  return (
    <input
      type="text"
      className="oim-ul-rename"
      aria-label={t('userlayers.rename', 'Rename')}
      defaultValue={name}
      ref={field}
      onKeyDown={keys}
      onBlur={(event) => finishEditing(list, event.currentTarget.value)}
      onClick={only}
      onDoubleClick={only}
      onMouseDown={only}
    />
  )
}
