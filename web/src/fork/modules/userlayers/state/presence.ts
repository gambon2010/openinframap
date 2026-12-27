// Fork: who else has My layers open, and telling them you have (docs/plans/archive/
// live-sync.md; backend: userdata/presence.py): what each has selected, and the places
// pointed at ("Look here"). A sign only: nothing is locked.
import { Changes } from '../../../core/changes.ts'
import { type Person, type PointedAt, onLive } from '../../../services/live.ts'
import { type UserLayer, uuid } from '../model/model.ts'
import { sayHere, sendPoint } from './api.ts'

const SAY_AGAIN_MS = 20_000

type Selected = Person['selected'][number]

export class Presence extends Changes {
  /** The others there now. */
  people: Person[] = []
  /** The last place someone pointed at. */
  onPoint?: (point: PointedAt) => void
  /** This page, among those of your account. */
  private readonly page = uuid()
  /** What you've selected; null: My layers aren't open. */
  private yours: Selected[] | null = null

  constructor() {
    super()
    onLive('people', ({ people }) => {
      this.people = people
      this.notify()
    })
    onLive('point', (point) => this.onPoint?.(point))
    // The backend may have started again: it keeps who's there in memory.
    onLive('ready', () => this.sayAgain())
    setInterval(() => this.sayAgain(), SAY_AGAIN_MS)
    window.addEventListener('pagehide', () => {
      if (this.yours) this.say(null)
    })
  }

  /** What you've selected now (null: My layers closed); said if it's new. */
  tell(items: string[] | null, layerOf: (item: string) => UserLayer | undefined) {
    const selected =
      items &&
      items.flatMap((item) => {
        const layer = layerOf(item)
        return layer ? [{ layer: layer.id, item }] : []
      })
    if (JSON.stringify(selected) === JSON.stringify(this.yours)) return
    this.yours = selected
    this.say(selected)
  }

  /** "Look here", on the others' maps. */
  async pointAt(lon: number, lat: number): Promise<void> {
    await sendPoint(lon, lat)
  }

  private sayAgain() {
    if (this.yours) this.say(this.yours)
  }

  private say(selected: Selected[] | null) {
    // Not heard (offline): said again soon.
    void sayHere(this.page, selected).catch(() => undefined)
  }
}
