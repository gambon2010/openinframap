// Fork: a chip that's on or off (STYLE.md: several things each on or off, in a row):
// lit when on (oim-on), its state told to screen readers; chips in a row: `.oim-chips`.
// My layers' filters, a unit's marks, the picker's choices, a building's floors.
import './chip.css'
import type { ButtonHTMLAttributes } from 'react'
import clsx from 'clsx'

interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onToggle' | 'onClick'> {
  on: boolean
  /** Clicked: what it should be now. */
  onToggle: (on: boolean) => void
}

export function Chip({ on, onToggle, className, ...button }: ChipProps) {
  return (
    <button
      type="button"
      className={clsx('oim-chip', on && 'oim-on', className)}
      aria-pressed={on}
      onClick={() => onToggle(!on)}
      {...button}
    />
  )
}
