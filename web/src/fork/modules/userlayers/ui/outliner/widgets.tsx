// Fork: My layers' list (index.tsx): the list's small pieces: an icon button, a row
// reachable with Tab, a small sign on a row.
import {
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef
} from 'react'
import clsx from 'clsx'
import { type MenuItem, contextMenuHandlers } from '../../../../ui/context-menu.tsx'

interface IconButtonProps {
  title: string
  onClick: () => void
  children: ReactNode
}

/** A button in a row: the row itself isn't clicked. */
export function IconButton({ title, onClick, children }: IconButtonProps) {
  return (
    <button
      type="button"
      className="oim-ul-button oim-ul-icon"
      title={title}
      aria-label={title}
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
    >
      {children}
    </button>
  )
}

interface RowProps extends HTMLAttributes<HTMLElement> {
  as?: 'li' | 'div'
  /** Its right-click menu. */
  menu?: () => MenuItem[]
  /** Its name is being typed in it. */
  renaming?: boolean
}

/** A row reachable with Tab: Enter or Space does what a click does; the Menu key or
 * Shift+F10 opens its menu. */
export function Row({ as: Tag = 'div', menu, renaming = false, ...row }: RowProps) {
  const rowRef = useFocusOnceRenamed(renaming)
  const handlers = menu ? contextMenuHandlers(menu) : null
  const keys = (event: KeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      event.currentTarget.click()
    } else handlers?.onKeyDown(event)
  }
  return (
    <Tag
      ref={rowRef}
      tabIndex={renaming ? undefined : 0}
      onContextMenu={handlers?.onContextMenu}
      onKeyDown={keys}
      {...row}
    />
  )
}

/** The name given: the row has the focus again, unless something else took it. */
function useFocusOnceRenamed(renaming: boolean) {
  const row = useRef<HTMLElement | null>(null)
  const wasRenaming = useRef(false)
  useEffect(() => {
    const given = wasRenaming.current && !renaming
    if (given && document.activeElement === document.body) row.current?.focus()
    wasRenaming.current = renaming
  }, [renaming])
  return useCallback((element: HTMLElement | null) => {
    row.current = element
  }, [])
}

interface RowSignProps {
  /** Its meaning. */
  title: string
  children: ReactNode
  className?: string
}

/** A small sign on a row: locked, drawing into it. */
export function RowSign({ title, children, className }: RowSignProps) {
  return (
    <span className={clsx('oim-ul-row-icon', className)} title={title}>
      {children}
    </span>
  )
}
