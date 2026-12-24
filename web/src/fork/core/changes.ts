// Fork: something that changes and says so: the stores (My layers, the 3D view, the
// background...) extend it. `version` goes up with each change, so a React component
// showing a store that changes in place knows when to draw again (ui/react/use-changes.ts).

/** What can be followed: its version, and being told of each change. */
export interface Changing {
  readonly version: number
  /** Calls `listener` after each change; returns what stops it. */
  onChange: (listener: () => void) => () => void
}

export class Changes implements Changing {
  private listeners = new Set<() => void>()
  private count = 0

  get version(): number {
    return this.count
  }

  // An arrow, so it's always the same function (React subscribes again otherwise).
  onChange = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  notify() {
    this.count++
    // A copy: a listener may stop itself or another while they're told.
    for (const listener of [...this.listeners]) listener()
  }
}
