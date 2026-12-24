// Fork: playing back My layers' history (state/playback.ts): a timeline at the bottom of
// the map, step by step or played, the map showing each step (read-only,
// store.view) and following the item it changed.
import { clamp } from '../../../core/math.ts'
import { t } from '../../../core/i18n.ts'
import { tell } from '../../../ui/ask.tsx'
import { ActionButton } from './buttons.tsx'
import type { Workspace } from './workspace.tsx'

const SPEEDS = [0.5, 1, 2, 4]

export class Timeline {
  /** Whether the map goes to what each step changed. */
  follow = true

  constructor(private readonly ws: Workspace) {
    // Before the map, which pans with the arrows.
    document.addEventListener('keydown', (e) => this.stepOnKey(e), { capture: true })
  }

  /** ← and →: the previous and next change, while the history is shown. */
  private stepOnKey(e: KeyboardEvent) {
    if (this.ws.store.view.mode !== 'playback') return
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return
    e.preventDefault()
    e.stopPropagation()
    this.goTo(this.ws.playback.position + (e.key === 'ArrowLeft' ? -1 : 1))
  }

  /** The history at a step (0: before the first change), shown on the map. */
  goTo(position: number) {
    const { playback } = this.ws
    playback.stop()
    playback.position = clamp(position, 0, playback.changes.length)
    // At once, so the slider stays under the pointer; the map follows.
    this.ws.update()
    void this.showStep()
  }

  async open() {
    const { store, tools, playback } = this.ws
    if (store.unsavedCount) {
      void tell(
        t(
          'userlayers.history-save-first',
          'Save or discard your changes first: the history only has saved ones.'
        )
      )
      return
    }
    await this.ws.run(t('userlayers.history-loading', 'Loading the history'), async () => {
      await playback.load()
      tools.setTool({ mode: 'select' })
      tools.select(null)
      store.view.showPlayback()
      this.ws.toolbox.closePicker()
      playback.position = 0
      await this.showStep()
    })
  }

  private async showStep() {
    const { playback, renderer } = this.ws
    const snapshot = playback.snapshot()
    await renderer.render(snapshot, new Set())
    renderer.select(playback.feature())
    if (this.follow) playback.follow()
    this.ws.update()
  }

  togglePlaying() {
    const { playback } = this.ws
    if (playback.playing) playback.stop()
    else playback.play(() => void this.showStep())
    this.ws.update()
  }

  setSpeed(speed: number) {
    const { playback } = this.ws
    playback.speed = speed
    if (playback.playing) playback.play(() => void this.showStep())
    this.ws.update()
  }

  setFollow(follow: boolean) {
    this.follow = follow
    this.ws.update()
  }

  close() {
    const { store, renderer, playback } = this.ws
    playback.stop()
    store.view.goLive()
    renderer.select(null)
    void renderer.render(store.layers, store.hidden)
    this.ws.update()
  }
}

export function TimelineBar({ ws }: { ws: Workspace }) {
  if (ws.store.view.mode !== 'playback') return null
  const { playback, timeline } = ws
  const total = playback.changes.length
  return (
    <div className="oim-ul-timeline">
      <Controls ws={ws} />
      <div className="oim-ul-timeline-text">
        <span className="oim-ul-step">
          {total
            ? playback.describe(playback.snapshot())
            : t('userlayers.history-empty', 'Nothing saved yet.')}
        </span>
        <label className="oim-ul-inline">
          <input
            type="checkbox"
            checked={timeline.follow}
            onChange={(event) => timeline.setFollow(event.target.checked)}
          />
          {t('userlayers.follow', 'Follow on the map')}
        </label>
      </div>
    </div>
  )
}

function Controls({ ws }: { ws: Workspace }) {
  const { playback, timeline } = ws
  const { position, playing } = playback
  const total = playback.changes.length
  return (
    <div className="oim-ul-timeline-controls">
      <ActionButton title={t('userlayers.first', 'Start')} onClick={() => timeline.goTo(0)}>
        ⏮
      </ActionButton>
      <ActionButton
        title={t('userlayers.previous', 'Previous change (←)')}
        onClick={() => timeline.goTo(position - 1)}
      >
        ◀
      </ActionButton>
      <ActionButton
        primary
        title={playing ? t('userlayers.pause', 'Pause') : t('userlayers.play', 'Play')}
        onClick={() => timeline.togglePlaying()}
      >
        {playing ? '⏸' : '▶'}
      </ActionButton>
      <ActionButton
        title={t('userlayers.next', 'Next change (→)')}
        onClick={() => timeline.goTo(position + 1)}
      >
        ▶|
      </ActionButton>
      <ActionButton title={t('userlayers.last', 'Now')} onClick={() => timeline.goTo(total)}>
        ⏭
      </ActionButton>
      <select
        title={t('userlayers.speed', 'Speed')}
        value={playback.speed}
        onChange={(event) => timeline.setSpeed(Number(event.target.value))}
      >
        {SPEEDS.map((speed) => (
          <option key={speed} value={speed}>{`${speed}×`}</option>
        ))}
      </select>
      <input
        type="range"
        className="oim-ul-slider"
        aria-label={t('userlayers.step', 'Step')}
        min={0}
        max={total}
        step={1}
        value={position}
        onChange={(event) => timeline.goTo(Number(event.target.value))}
      />
      <ActionButton
        className="oim-ul-icon"
        title={t('userlayers.history-exit', 'Back to now')}
        onClick={() => timeline.close()}
      >
        ×
      </ActionButton>
    </div>
  )
}
