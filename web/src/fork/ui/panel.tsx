// Fork: the shared panel chrome (fork/ui/panel.css): a title bar with a close
// button, and a body that scrolls.
import type { ReactNode } from 'react'
import clsx from 'clsx'
import { t } from '../core/i18n.ts'
import './panel.css'

interface PanelProps {
  title: string
  onClose: () => void
  children: ReactNode
  className?: string
  bodyClass?: string
  /** In the title bar, before ×. */
  actions?: ReactNode
}

/** A panel: its title bar (`actions`, then ×) and its body. */
export function Panel({ title, onClose, children, className, bodyClass, actions }: PanelProps) {
  return (
    <div className={clsx('oim-panel', className)} role="dialog" aria-label={title}>
      <PanelHeader title={title} onClose={onClose}>
        {actions}
      </PanelHeader>
      <div className={clsx('oim-panel-body', bodyClass)}>{children}</div>
    </div>
  )
}

interface PanelHeaderProps {
  title: string
  onClose: () => void
  /** What × says (default: Close). */
  closeTitle?: string
  children?: ReactNode
}

export function PanelHeader({ title, onClose, closeTitle, children }: PanelHeaderProps) {
  return (
    <div className="oim-panel-header">
      <h2>{title}</h2>
      {children}
      <PanelButton title={closeTitle ?? t('panel.close', 'Close')} onClick={onClose}>
        ×
      </PanelButton>
    </div>
  )
}

interface PanelButtonProps {
  title: string
  onClick: () => void
  children: ReactNode
  className?: string
}

/** A square button of a title bar. */
export function PanelButton({ title, onClick, children, className }: PanelButtonProps) {
  return (
    <button
      type="button"
      className={clsx('oim-panel-button', className)}
      title={title}
      aria-label={title}
      onClick={onClick}
    >
      {children}
    </button>
  )
}
