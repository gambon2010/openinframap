// Fork: the 3D view, on or off (the 3D button, modules/view3d): the map can be tilted
// and turned, and buildings rise (modules/buildings). They meet here: modules don't
// import each other. Kept in this browser; off at first.
import { Changes } from '../core/changes.ts'
import { readText, writeText } from '../core/storage.ts'

const KEY = 'oim-3d'

class View3d extends Changes {
  private shown = readText(KEY) === 'on'

  on(): boolean {
    return this.shown
  }

  set(value: boolean) {
    if (value === this.shown) return
    this.shown = value
    writeText(KEY, value ? 'on' : 'off')
    this.notify()
  }
}

export const view3d = new View3d()
