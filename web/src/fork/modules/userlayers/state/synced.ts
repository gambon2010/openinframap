// Fork: My layers, yours and the server's together (docs/plans/archive/live-sync.md):
// what's saved, your changes on their way there and those waiting (kept in this browser
// too: local.ts), and the layers shown: all of it, one on the other. What others saved is
// merged in as it comes (reconcile.ts, settle.ts). The changes you can make: store.ts;
// when they're sent: sender.ts.
import { Changes } from '../../../core/changes.ts'
import { Change, ChangeOp, UserFeature, UserLayer, uuid } from '../model/model.ts'
import { RefusedError, StaleError } from './api.ts'
import { applyChange, applyStep, cloneLayers, differences } from './changes.ts'
import { local } from './local.ts'
import {
  Bases,
  Conflict,
  baseOf,
  changeKey,
  featureKey,
  findFeature,
  reconcile,
  yoursOn
} from './reconcile.ts'
import { Replaced } from './replaced.ts'
import { asKept } from './same.ts'
import { settle } from './settle.ts'
import { type Saved, catchUp, loadSaved, nothingSaved, send } from './transport.ts'
import { UndoHistory } from './undo.ts'

// A version no item has: what was just sent, before the server says which it is now.
const JUST_SENT = -1

export class SyncedLayers extends Changes {
  layers = new Map<string, UserLayer>()
  /** Your changes waiting to be sent (at the first load(), those this browser kept). */
  pending: Change[] = []
  /** Your changes on their way. */
  private sending: Change[] = []
  /** How what your changes touch was when they started (reconcile.ts). */
  private bases: Bases = {}
  /** What's saved (the layers before your changes). */
  private saved = nothingSaved()
  private history = new UndoHistory()
  private restored = false
  /** What both you and someone else changed, to choose: nothing is sent until then. */
  conflicts: Conflict[] = []
  /** What you'd just changed that someone replaced. */
  readonly replaced = new Replaced()
  /** Items of yours that can't be saved where they are (their layer is gone, or not
   * yours to change any more). */
  lost: UserFeature[] = []
  loaded = false
  /** The server gave its layers: yours can be sent. */
  reached = false
  error: string | null = null

  constructor() {
    super()
    // Your changes can't be kept in this browser (or can again): the page says so.
    local.onTrouble(() => this.notify())
  }

  /** Why your unsent changes can't be kept in this browser (null: they are). */
  get keepTrouble(): string | null {
    return local.trouble
  }

  // --- What you do ------------------------------------------------------------------

  protected change(op: ChangeOp, layer_id: string, feature_id?: string, data?: Change['data']): Change {
    const kept = data?.geometry ? { ...data, geometry: asKept(data.geometry) } : data
    return { op, layer_id, feature_id, data: kept, made_at: new Date().toISOString() }
  }

  /** Your changes, as one step: shown at once, kept, to be sent; one undo. */
  protected commit(changes: Change[]) {
    if (!changes.length) return
    const batch = uuid()
    for (const change of changes) {
      change.batch = batch
      this.noteBase(change)
    }
    const step = applyStep(this.layers, changes)
    this.pending = [...this.pending, ...changes]
    this.history.add(step, batch)
    this.replaced.did(step)
    this.keep()
    this.notify()
  }

  /** The first change to something: how it's saved, and its version. */
  private noteBase(change: Change) {
    const key = changeKey(change)
    this.bases[key] ??= baseOf(this.saved.layers, key)
  }

  get canUndo(): boolean {
    return this.history.canUndo
  }

  get canRedo(): boolean {
    return this.history.canRedo
  }

  /** Take back your last step (all of it): dropped if it wasn't sent, else by new changes. */
  undo() {
    this.replacePending(this.history.undo(this.pending, this.layers))
  }

  redo() {
    this.replacePending(this.history.redo(this.pending, this.layers))
  }

  private replacePending(pending: Change[] | null) {
    if (!pending) return
    this.replaced.forget()
    for (const change of pending) this.noteBase(change)
    this.setPending(pending)
  }

  /** The changes waiting are these now: the layers made again from them. */
  private setPending(pending: Change[]) {
    this.pending = pending
    this.rebuild()
    this.keep()
    this.notify()
  }

  /** The layers from the saved ones and your changes. */
  private rebuild() {
    this.layers = cloneLayers(this.saved.layers)
    for (const change of this.unsent()) applyChange(this.layers, change)
  }

  /** Whether some of your changes aren't saved yet, on their way or waiting. */
  get hasUnsent(): boolean {
    return this.unsent().length > 0
  }

  private unsent(): Change[] {
    return [...this.sending, ...this.pending]
  }

  private keep() {
    // What your changes no longer touch (undone, sent) starts afresh next time.
    const touched = new Set(this.unsent().map(changeKey))
    this.bases = Object.fromEntries(Object.entries(this.bases).filter(([key]) => touched.has(key)))
    local.setBases(this.bases)
    local.setPending(this.unsent())
  }

  /** How many layers and items differ from what's saved: changes that cancel out (lock
   * then unlock) count for nothing. */
  get unsavedCount(): number {
    return differences(this.saved.layers, this.layers)
  }

  // --- With the server --------------------------------------------------------------

  private exchanges: Promise<unknown> = Promise.resolve()

  /** One exchange with the server at a time: each starts from what the last one gave. */
  private exchange<T>(task: () => Promise<T>): Promise<T> {
    const run = this.exchanges.then(task)
    this.exchanges = run.catch(() => undefined)
    return run
  }

  /** The changes this browser kept (a reload, a crash), before any made since. */
  private async restore() {
    if (this.restored) return
    this.restored = true
    const kept = await local.load()
    this.pending = [...kept.pending, ...this.pending]
    // A base kept is older than one noted since for the same thing: it wins.
    this.bases = { ...this.bases, ...kept.bases }
    // Written now (nothing was before: it would have overwritten what was kept).
    this.keep()
  }

  /** The saved layers, your unsent changes on top. */
  load(): Promise<void> {
    return this.exchange(async () => {
      await this.restore()
      try {
        this.take(await loadSaved())
        this.reached = true
        this.error = null
      } catch (e) {
        this.error = String((e as Error).message ?? e)
      }
      this.loaded = true
      this.notify()
    })
  }

  private asked = false

  /** Something was saved, up to the log's change `last`: what's new is asked for (once,
   * for all those told while waiting). */
  async refresh(last = Infinity) {
    if (this.asked || last <= this.saved.last) return
    this.asked = true
    await this.exchange(async () => {
      this.asked = false
      if (!this.reached || last <= this.saved.last) return
      try {
        this.take(await catchUp(this.saved))
        this.notify()
      } catch {
        // Offline for a moment: asked again once connected (services/live.ts).
      }
    })
  }

  /** What's saved now: your changes brought onto it. */
  private take(fresh: Saved) {
    if (this.isUntouched(fresh)) this.saved = fresh
    else this.bringUpToDate(fresh)
    this.rebuild()
    this.replaced.compare(fresh, new Set(this.pending.map((change) => change.feature_id ?? '')))
  }

  /** Whether nobody saved anything your changes touch. */
  private isUntouched({ layers }: Saved): boolean {
    const made = new Set(this.pending.filter((c) => c.op === 'layer_create').map((c) => c.layer_id))
    return this.pending.every((change) => {
      const key = changeKey(change)
      const base = this.bases[key]
      const isThere = layers.has(change.layer_id) || made.has(change.layer_id)
      return isThere && !!base && baseOf(layers, key).version === base.version
    })
  }

  private bringUpToDate(fresh: Saved) {
    const yours = yoursOn(fresh.layers, this.bases, this.pending)
    const merged = reconcile(this.bases, this.pending, yours, fresh.layers)
    const { pending, asked, deleted } = settle(merged.conflicts, merged.pending)
    this.saved = fresh
    this.bases = merged.bases
    // Those not chosen yet stay, while you still have changes to them (their base is now
    // the server's, so merging again wouldn't find them).
    const still = this.conflicts.filter(
      (old) => !asked.some((c) => c.key === old.key) && pending.some((c) => changeKey(c) === old.key)
    )
    this.conflicts = [...still, ...asked]
    this.replaced.deleted(deleted, fresh)
    this.lost.push(...merged.lost.map(({ feature }) => feature))
    this.pending = pending
    this.keep()
  }

  /**
   * Send your changes; the server logs them for the history. If someone else saved some
   * of the same items meanwhile, nothing is: theirs are fetched and merged with yours, to
   * send again (StaleError). Refused for good: what can't be saved is taken out
   * (RefusedError; `lost`).
   */
  save(): Promise<void> {
    return this.exchange(async () => {
      if (!this.pending.length || this.conflicts.length) return
      if (!this.unsavedCount) {
        this.sent(this.saved)
        return
      }
      this.sending = this.pending
      this.pending = []
      try {
        const saved = await send(this.sending, this.bases, this.saved)
        this.sent(saved)
      } catch (e) {
        this.pending = this.unsent()
        this.sending = []
        if (e instanceof StaleError) this.take(await catchUp(this.saved))
        if (e instanceof RefusedError) {
          this.setAside(this.pending[e.place])
          this.take(await loadSaved())
        }
        this.notify()
        throw e
      }
    })
  }

  /** What was on its way is saved. What you've changed since started from there. */
  private sent(saved: Saved) {
    const layers = cloneLayers(this.saved.layers)
    if (!this.sending.length) this.pending = []
    for (const change of this.sending) applyChange(layers, change)
    const sent = new Set(this.sending.map(changeKey))
    this.sending = []
    const bases: Bases = {}
    for (const key of this.pending.map(changeKey))
      bases[key] = sent.has(key) ? { ...baseOf(layers, key), version: JUST_SENT } : this.bases[key]
    this.bases = bases
    this.take(saved)
    this.keep()
    this.notify()
  }

  /** The server won't have this change, nor any other in its layer: out of what's sent. */
  private setAside({ layer_id }: Change) {
    const refused = this.pending.filter((change) => change.layer_id === layer_id)
    for (const id of new Set(refused.map((change) => change.feature_id))) {
      const item = id && findFeature(this.layers, id)
      if (item && item.layerId === layer_id) this.lost.push(item.feature)
    }
    this.pending = this.pending.filter((change) => change.layer_id !== layer_id)
    this.keep()
  }

  /** Forget your unsent changes and go back to what's saved. */
  async discard() {
    this.history.discarded(this.pending)
    this.replaced.forget()
    this.conflicts = []
    this.setPending([])
    await this.refresh()
  }

  // --- Conflicts --------------------------------------------------------------------

  /** Whether an item or layer is in conflict (shown as such on the map and in the list). */
  inConflict(key: string): boolean {
    return this.conflicts.some((c) => c.key === key)
  }

  isFeatureInConflict(featureId: string): boolean {
    return this.inConflict(featureKey(featureId))
  }

  /** Settle a conflict: keep your version (sent), or take theirs. */
  resolve(key: string, keep: 'mine' | 'theirs') {
    this.conflicts = this.conflicts.filter((c) => c.key !== key)
    this.setPending(
      keep === 'theirs' ? this.pending.filter((change) => changeKey(change) !== key) : this.pending
    )
  }

  resolveAll(keep: 'mine' | 'theirs') {
    for (const { key } of [...this.conflicts]) this.resolve(key, keep)
  }
}
