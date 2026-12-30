// Fork: a window over the page, on a dimmed backdrop (Settings, a question), closed by
// ×, a click beside it or Escape.
import { type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useRef } from 'react'
import clsx from 'clsx'
import { Panel } from './panel.tsx'
import { slotIn } from './react/mount.tsx'

interface ModalProps {
  title: string
  onClose: () => void
  children: ReactNode
  className?: string
}

function Modal({ title, onClose, children, className }: ModalProps) {
  const backdrop = useRef<HTMLDivElement>(null)
  // The keys go to the window (Escape closes it), unless a field in it took the focus.
  useEffect(() => {
    if (!backdrop.current?.contains(document.activeElement)) backdrop.current?.focus()
  }, [])
  // A button that went away once clicked takes the focus with it: the keys then go to the
  // page, and Escape still closes the window in front.
  useEffect(() => {
    const closeWithoutFocus = (event: globalThis.KeyboardEvent) => {
      const inFront = [...document.querySelectorAll('.oim-modal-backdrop')].at(-1)
      if (event.key !== 'Escape' || event.target !== document.body || inFront !== backdrop.current) return
      event.stopPropagation()
      onClose()
    }
    document.addEventListener('keydown', closeWithoutFocus, { capture: true })
    return () => document.removeEventListener('keydown', closeWithoutFocus, { capture: true })
  }, [onClose])
  const closeBeside = (event: MouseEvent) => {
    if (event.target === event.currentTarget) onClose()
  }
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    // Only the window: the map's tool and selection stay.
    event.stopPropagation()
    onClose()
  }
  return (
    <div
      className="oim-modal-backdrop"
      ref={backdrop}
      tabIndex={-1}
      onClick={closeBeside}
      onKeyDown={closeOnEscape}
    >
      <Panel className={clsx('oim-modal', className)} title={title} onClose={onClose}>
        {children}
      </Panel>
    </div>
  )
}

/** A window on the page: how to close it, and `closed`, which settles then, however it
 * was closed. */
export interface ShownModal {
  close: () => void
  closed: Promise<void>
}

/** Shows a window; `content` gets what closes it. */
export function showModal(
  title: string,
  content: (close: () => void) => ReactNode,
  className?: string
): ShownModal {
  let close = () => {}
  const closed = new Promise<void>((done) => {
    close = () => {
      remove()
      done()
    }
  })
  const remove = slotIn(
    document.body,
    <Modal title={title} className={className} onClose={close}>
      {content(close)}
    </Modal>
  )
  return { close, closed }
}
