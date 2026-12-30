// Fork: the fields two computers changed without knowing of each other (web-backend
// userdata/exchange/to_check.py): the later change stayed; both values wait for someone
// to say which is right. And how many layers wait to be accepted.
import { Changes } from '../../../core/changes.ts'
import { onLive } from '../../../services/live.ts'
import { json, sendJson } from './api.ts'

const TO_CHECK = '/userdata/to-check'

export interface Mark {
  id: number
  layer_id: string
  /** null: the layer itself. */
  feature_id: string | null
  /** As merge.ts names them. */
  field: string
  kept: unknown
  other: unknown
  kept_by: string | null
  other_by: string | null
}

export class ToCheck extends Changes {
  marks: Mark[] = []
  /** Layers other computers would like to share, not answered yet. */
  offers = 0

  constructor() {
    super()
    for (const kind of ['ready', 'changes', 'access'] as const) onLive(kind, () => void this.load())
  }

  async load() {
    try {
      const { items, offers } = await json<{ items: Mark[]; offers: number }>(await fetch(TO_CHECK))
      this.marks = items
      this.offers = offers
    } catch {
      return // out of reach: asked again at the next change, or once back
    }
    this.notify()
  }

  /** Keep it as it is, or put the other value back. */
  async settle(mark: Mark, putBack: boolean) {
    await sendJson('POST', `${TO_CHECK}/${mark.id}`, { put_back: putBack })
    await this.load()
  }
}
