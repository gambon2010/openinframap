// Fork: sends your changes by themselves (docs/plans/archive/live-sync.md): each step as
// soon as it's done, one batch at a time; again after a while when the server can't be
// reached. In a draft they wait until you publish them.
import { Changes } from '../../../core/changes.ts'
import { readText, writeText } from '../../../core/storage.ts'
import { RefusedError, StaleError } from './api.ts'
import type { SyncedLayers } from './synced.ts'

const DRAFT_KEY = 'oim-userlayers-draft'
const FIRST_RETRY_MS = 1000
const LONGEST_RETRY_MS = 30_000

/** saved: nothing to send; draft: waiting for you to publish; offline: for the server. */
export type SendingState = 'saved' | 'sending' | 'draft' | 'offline' | 'conflict'

export class Sender extends Changes {
  /** Your changes stay yours until you publish them (in this browser). */
  draft = readText(DRAFT_KEY) === '1'
  private busy = false
  private offline = false
  /** Why the server didn't answer, the last time. */
  trouble = ''
  private retryMs = FIRST_RETRY_MS
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(private readonly store: SyncedLayers) {
    super()
    store.onChange(() => this.next())
    if (typeof window !== 'undefined') window.addEventListener('online', () => this.tryNow())
  }

  get state(): SendingState {
    if (this.store.conflicts.length) return 'conflict'
    if (this.busy && !this.offline) return 'sending'
    if (!this.store.hasUnsent) return this.store.reached || !this.store.loaded ? 'saved' : 'offline'
    if (this.draft) return 'draft'
    return this.offline ? 'offline' : 'sending'
  }

  setDraft(draft: boolean) {
    this.draft = draft
    writeText(DRAFT_KEY, draft ? '1' : '0')
    this.notify()
    this.next()
  }

  /** The connection is back: no more waiting. */
  tryNow() {
    clearTimeout(this.timer)
    this.timer = undefined
    this.next()
  }

  /** Send a draft's changes, or those waiting for the server; whether they all went. */
  async publish(): Promise<boolean> {
    while (this.store.hasUnsent && !this.store.conflicts.length) {
      if (!(await this.send())) return false
    }
    return !this.store.hasUnsent
  }

  /** Something may have to be sent, or the layers asked for again. */
  private next() {
    const { store } = this
    if (this.busy || this.timer || !store.loaded) return
    if (!store.reached) void this.send()
    else if (!this.draft && store.pending.length && !store.conflicts.length) void this.send()
  }

  /** One exchange; whether another may follow at once. */
  private async send(): Promise<boolean> {
    this.busy = true
    this.notify()
    const answered = await this.exchange()
    this.busy = false
    this.offline = !answered
    if (answered) this.retryMs = FIRST_RETRY_MS
    else this.retryLater()
    this.notify()
    this.next()
    return answered
  }

  private async exchange(): Promise<boolean> {
    const { store } = this
    if (!store.reached) {
      await store.load()
      this.trouble = store.error ?? ''
      return store.reached
    }
    try {
      await store.save()
      return true
    } catch (e) {
      // Merged with what they saved, or taken out: the rest goes next.
      if (e instanceof StaleError || e instanceof RefusedError) return true
      this.trouble = String((e as Error).message ?? e)
      return false
    }
  }

  private retryLater() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.tryNow(), this.retryMs)
    this.retryMs = Math.min(this.retryMs * 2, LONGEST_RETRY_MS)
  }
}
