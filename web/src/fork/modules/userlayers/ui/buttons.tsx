// Fork: My layers' buttons (toolbar, timeline, cards): a label or an icon, and a look.
import type { ButtonHTMLAttributes } from 'react'
import clsx from 'clsx'

interface ActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** The main one. */
  primary?: boolean
  /** Lit: what it switches is on. */
  active?: boolean
}

export function ActionButton({ primary, active, className, ...button }: ActionButtonProps) {
  return (
    <button
      type="button"
      className={clsx('oim-ul-button', primary && 'primary', active && 'oim-on', className)}
      {...button}
    />
  )
}
