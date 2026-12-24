// Fork: the details panel on the left (instead of a popup over the map): a map
// feature's details (modules/details), a My layers item's card... One for the
// whole page, in the left column (left-column.tsx). Also the side panels' look
// and buttons (details.css).
//
// Minimise keeps the panel's highlight on the map and shrinks it to its title;
// close removes both. Showing something else replaces the content.
import { Fragment, type ReactNode } from 'react'
import clsx from 'clsx'
import { Changes } from '../core/changes.ts'
import { t } from '../core/i18n.ts'
import { useChanges } from './react/use-changes.ts'
import './details.css'

/** What the panel shows, for any module to change. */
export class Details extends Changes {
  /** What's shown (null: closed). */
  content: ReactNode = null
  minimised = false
  /** How many times something was shown: each its own, nothing kept from the last. */
  shows = 0
  private onClose?: () => void
  private shownListeners: (() => void)[] = []

  /** Called each time something is shown (e.g. a selected circuit closes). */
  onShow(listener: () => void) {
    this.shownListeners.push(listener)
  }

  /** Show content; onClose runs when it's closed or replaced (e.g. to clear a highlight). */
  show(content: ReactNode, onClose?: () => void) {
    this.closed()
    this.onClose = onClose
    this.content = content
    this.minimised = false
    this.shows++
    this.notify()
    for (const listener of this.shownListeners) listener()
  }

  isOpen(): boolean {
    return this.content !== null
  }

  close() {
    if (!this.isOpen()) return
    this.content = null
    this.notify()
    this.closed()
  }

  toggleMinimised() {
    this.minimised = !this.minimised
    this.notify()
  }

  private closed() {
    const onClose = this.onClose
    this.onClose = undefined
    onClose?.()
  }
}

export function DetailsPanel({ details }: { details: Details }) {
  useChanges(details)
  if (!details.isOpen()) return null
  return (
    <div
      className={clsx(
        'maplibregl-ctrl oim-popup oim-popup-info oim-side-panel oim-info-panel',
        details.minimised && 'minimised'
      )}
    >
      <div className="oim-side-panel-buttons">
        <SideButton
          title={details.minimised ? t('panel.restore', 'Restore') : t('panel.minimise', 'Minimise')}
          text={details.minimised ? '+' : '–'}
          onClick={() => details.toggleMinimised()}
        />
        <SideButton title={t('panel.close', 'Close')} text="×" onClick={() => details.close()} />
      </div>
      <div className="oim-side-panel-body">
        <Fragment key={details.shows}>{details.content}</Fragment>
      </div>
    </div>
  )
}

function SideButton({ title, text, onClick }: { title: string; text: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="oim-side-panel-button"
      title={title}
      aria-label={title}
      onClick={onClick}
    >
      {text}
    </button>
  )
}
