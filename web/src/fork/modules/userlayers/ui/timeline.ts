// Fork: looking at My layers' past: which step of the history the map and the list show
// (read-only: store.view.past), going from one to another, playing them, the layers hidden
// meanwhile. The bar at the bottom of the map: timeline-bar.tsx; the replay itself:
// state/playback.ts; the named moments: situations.tsx.
import { clamp } from '../../../core/math.ts'
import { t } from '../../../core/i18n.ts'
import { onArrowKeys } from '../../../ui/arrow-keys.ts'
import { onlyTimeBar } from '../../../ui/time-bar.tsx'
import { followItems } from '../map/zoom.ts'
import { type Piece, pieceAt, pieceBeside, positionAt } from '../model/history.ts'
import type { UserLayer } from '../model/model.ts'
import { notCovered, situationPosition } from '../model/situations.ts'
import type { Situation } from '../state/api.types.ts'
import { allSaved } from './sending.tsx'
import type { Workspace } from './workspace.tsx'

/** Each step is shown this long while playing, at speed 1. */
const MS_PER_STEP = 900

export class Timeline {
  position = 0
  /** Whether the map goes to what each step changed. */
  follow = true
  /** Going change by change, not by whole pieces of work. */
  byChange = false
  speed = 1
  /** The layers hidden during this look (a situation has its own). */
  private hidden = new Set<string>()
  private timer: number | undefined

  constructor(private readonly ws: Workspace) {
    onArrowKeys(
      () => this.isOpen,
      (by) => this.step(by)
    )
  }

  get isOpen(): boolean {
    return !this.ws.store.view.live
  }

  get playing(): boolean {
    return this.timer !== undefined
  }

  /** What the step shows: a whole piece of work, or its last change only. */
  get piece(): Piece | undefined {
    const piece = pieceAt(this.ws.playback.pieces, this.position)
    const isWhole = piece?.to === this.position && !this.byChange
    return piece && !isWhole ? { from: this.position - 1, to: this.position } : piece
  }

  /** Opened on what there is now; what's hidden now is hidden there too. */
  async open() {
    const { store, tools, playback, toolbox } = this.ws
    const inDraft = t(
      'userlayers.history-draft-first',
      'Publish or discard your draft first: the history only has what was sent.'
    )
    if (!(await allSaved(this.ws, inDraft))) return
    onlyTimeBar(this)
    await this.ws.run(t('userlayers.history-loading', 'Loading the history'), async () => {
      await Promise.all([playback.load(), this.ws.situations.load()])
      tools.setTool({ mode: 'select' })
      tools.select(null)
      toolbox.closePicker()
      this.hidden = new Set(store.hidden)
      this.position = playback.changes.length
      this.show()
    })
  }

  close() {
    if (!this.isOpen) return
    this.stop()
    this.ws.store.view.past = null
    this.ws.renderer.select(null)
    this.ws.store.notify()
  }

  goTo(position: number) {
    this.stop()
    this.showStep(position)
  }

  /** To the last change at or before a place of the slider. */
  goToPlace(place: number) {
    this.goTo(positionAt(this.ws.playback.places, place))
  }

  /** To the step before or the next: a piece of work, or a change. */
  step(by: -1 | 1) {
    this.goTo(this.stepBeside(by))
  }

  private stepBeside(by: -1 | 1): number {
    return this.byChange ? this.position + by : pieceBeside(this.ws.playback.pieces, this.position, by)
  }

  /** A situation: its moment, with its own layers. */
  visit(situation: Situation) {
    this.stop()
    this.position = situationPosition(this.ws.playback.changes, situation)
    this.show(situation)
  }

  togglePlaying() {
    if (this.playing) {
      this.stop()
      this.ws.update()
      return
    }
    // At the end: from the start again.
    if (this.position >= this.ws.playback.changes.length) this.position = 0
    this.play()
    this.showStep(this.stepBeside(1))
  }

  private play() {
    this.stop()
    this.timer = window.setInterval(() => {
      const next = this.stepBeside(1)
      if (next >= this.ws.playback.changes.length) this.stop()
      this.showStep(next)
    }, MS_PER_STEP / this.speed)
  }

  private stop() {
    window.clearInterval(this.timer)
    this.timer = undefined
  }

  setSpeed(speed: number) {
    this.speed = speed
    if (this.playing) this.play()
    this.ws.update()
  }

  setFollow(follow: boolean) {
    this.follow = follow
    this.ws.update()
  }

  setByChange(byChange: boolean) {
    this.byChange = byChange
    this.showStep(this.position)
  }

  /** The step on the map, what it changed highlighted, in view if asked. */
  private showStep(position: number) {
    const { playback, renderer, map } = this.ws
    this.position = clamp(position, 0, playback.changes.length)
    const { layers, hidden } = this.show()
    const hiddenLayers = [...hidden].map((id) => layers.get(id))
    const isHidden = (id: string) => hiddenLayers.some((layer) => layer?.features.has(id))
    const changed = this.piece ? playback.changedItems(this.piece) : []
    const items = changed.filter((item) => !isHidden(item.id))
    renderer.selectAll(items)
    if (this.follow) followItems(map, items)
  }

  private show(situation: Situation | null = null): { layers: Map<string, UserLayer>; hidden: Set<string> } {
    const { store, playback, renderer } = this.ws
    const layers = playback.layersAt(this.position)
    const hidden = situation ? notCovered(layers.keys(), situation) : this.hidden
    store.view.past = { layers, hidden, situation }
    renderer.select(null)
    store.notify()
    return { layers, hidden }
  }
}
