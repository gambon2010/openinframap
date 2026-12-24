// Fork: a tick box that can be half ticked (some of what it stands for is on), which
// HTML has no attribute for.
import { type InputHTMLAttributes, useEffect, useRef } from 'react'

export interface Tick {
  checked: boolean
  indeterminate: boolean
}

interface TickBoxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  tick: Tick
  /** Clicked: what it should be now. */
  onTick: (on: boolean) => void
}

export function TickBox({ tick, onTick, ...input }: TickBoxProps) {
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (box.current) box.current.indeterminate = tick.indeterminate
  })
  return (
    <input
      type="checkbox"
      ref={box}
      checked={tick.checked}
      onChange={(event) => onTick(event.target.checked)}
      {...input}
    />
  )
}
