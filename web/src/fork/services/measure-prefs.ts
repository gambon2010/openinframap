// Fork: your measuring preferences, as the drawing and the kinds need them: the
// north bearings are measured from (set in My layers' settings), and the distances
// new range rings get (the last set on a ring's card). Kept per account in
// personal.ts: the store loads them here and saves what changes.
import { Changes } from '../core/changes.ts'
import type { North } from '../core/north.ts'

/** The distances new range rings get at first (metres). */
export const DEFAULT_RADII = [1000, 5000, 10000]

interface MeasurePrefs {
  north: North
  radii: number[]
}

class YourMeasurePrefs extends Changes implements MeasurePrefs {
  north: North = 'true'
  radii = DEFAULT_RADII

  set(changes: Partial<MeasurePrefs>) {
    const changed = Object.entries(changes).some(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(this[key as keyof MeasurePrefs])
    )
    if (!changed) return
    Object.assign(this, changes)
    this.notify()
  }
}

export const measurePrefs = new YourMeasurePrefs()
