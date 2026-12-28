// Fork: the bar of My layers' past (timeline.ts), at the bottom of the map: a slider going
// by time (its quiet hours shortened), the situations as flags on it, and what each step was.
import clsx from 'clsx'
import { t } from '../../../core/i18n.ts'
import { contextMenuHandlers, openContextMenuFor } from '../../../ui/context-menu.tsx'
import { pieceAt } from '../model/history.ts'
import { shortTime, situationPosition, situationTime } from '../model/situations.ts'
import type { Situation } from '../state/api.types.ts'
import { changeWords, pieceWords } from '../state/history-words.ts'
import { ActionButton } from './buttons.tsx'
import type { Workspace } from './workspace.tsx'

const SPEEDS = [0.5, 1, 2, 4]
/** A flag's name shows, after it or before it, if nothing else is this near (of the
 * slider's length). */
const ROOM_FOR_NAME = 0.16

export function TimelineBar({ ws }: { ws: Workspace }) {
  if (!ws.timeline.isOpen) return null
  return (
    <div className="oim-ul-timeline oim-ul-past">
      <Controls ws={ws} />
      <StepText ws={ws} />
    </div>
  )
}

function Controls({ ws }: { ws: Workspace }) {
  const { timeline, playback } = ws
  const { playing } = timeline
  return (
    <div className="oim-ul-timeline-controls">
      <ActionButton title={t('userlayers.first', 'Start')} onClick={() => timeline.goTo(0)}>
        ⏮
      </ActionButton>
      <ActionButton title={t('userlayers.previous', 'The step before (←)')} onClick={() => timeline.step(-1)}>
        ◀
      </ActionButton>
      <ActionButton
        primary
        title={playing ? t('userlayers.pause', 'Pause') : t('userlayers.play', 'Play')}
        onClick={() => timeline.togglePlaying()}
      >
        {playing ? '⏸' : '▶'}
      </ActionButton>
      <ActionButton title={t('userlayers.next', 'The next step (→)')} onClick={() => timeline.step(1)}>
        ▶|
      </ActionButton>
      <ActionButton
        title={t('userlayers.last', 'The latest')}
        onClick={() => timeline.goTo(playback.changes.length)}
      >
        ⏭
      </ActionButton>
      <select
        title={t('userlayers.speed', 'Speed')}
        value={timeline.speed}
        onChange={(event) => timeline.setSpeed(Number(event.target.value))}
      >
        {SPEEDS.map((speed) => (
          <option key={speed} value={speed}>{`${speed}×`}</option>
        ))}
      </select>
      <TimeSlider ws={ws} />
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

function TimeSlider({ ws }: { ws: Workspace }) {
  const { timeline, playback } = ws
  const end = playback.places[playback.changes.length] ?? 0
  return (
    <div className="oim-ul-time">
      <Flags ws={ws} end={end} />
      <input
        type="range"
        className="oim-ul-slider"
        aria-label={t('userlayers.time', 'Time')}
        aria-valuetext={timeOf(ws, timeline.position)}
        min={0}
        max={end}
        step="any"
        disabled={!end}
        value={playback.places[timeline.position]}
        onChange={(event) => timeline.goToPlace(Number(event.target.value))}
      />
    </div>
  )
}

/** The situations on the slider: a click goes there, a right-click renames or removes. */
function Flags({ ws, end }: { ws: Workspace; end: number }) {
  const { situations, playback, timeline } = ws
  const placeOf = (situation: Situation) =>
    playback.places[situationPosition(playback.changes, situation)] / (end || 1)
  const flags = situations.shown.map((situation) => ({ situation, place: placeOf(situation) }))
  flags.sort((a, b) => a.place - b.place)
  return (
    <div className="oim-ul-flags">
      {flags.map(({ situation, place }, at) => {
        const hasRoomAfter = (flags[at + 1]?.place ?? 1) - place >= ROOM_FOR_NAME
        // Twice as much: the flag before may have its name on that side.
        const hasRoomBefore = place - (flags[at - 1]?.place ?? 0) >= 2 * ROOM_FOR_NAME
        const isBefore = !hasRoomAfter && hasRoomBefore
        return (
          <button
            key={situation.id}
            type="button"
            className={clsx(
              'oim-ul-flag',
              isBefore && 'before',
              situation === situations.viewing && 'oim-on'
            )}
            style={{ left: `${place * 100}%` }}
            title={`${situation.name} · ${situationTime(situation)}`}
            onClick={() => timeline.visit(situation)}
            {...contextMenuHandlers(() => situations.menuOf(situation))}
          >
            <span>⚑</span>
            {(hasRoomAfter || hasRoomBefore) && <span className="oim-ul-flag-name">{situation.name}</span>}
          </button>
        )
      })}
    </div>
  )
}

function StepText({ ws }: { ws: Workspace }) {
  const { timeline, situations } = ws
  return (
    <div className="oim-ul-timeline-text">
      <OpenPiece ws={ws} />
      <span className="oim-ul-step">{stepWords(ws)}</span>
      <ActionButton
        title={t('userlayers.situations-title', 'Situations: the moments given a name')}
        onClick={(event) => openContextMenuFor(event.currentTarget, situations.menu())}
      >
        {`⚑ ${t('userlayers.situations', 'Situations')} ▾`}
      </ActionButton>
      <ActionButton
        disabled={!timeline.position}
        title={t('userlayers.situation-title', 'A situation: the layers shown, as they are at this moment')}
        onClick={() => void situations.nameThis()}
      >
        {t('userlayers.name-moment', 'Name this moment…')}
      </ActionButton>
      <label className="oim-ul-inline">
        <input
          type="checkbox"
          checked={timeline.follow}
          onChange={(event) => timeline.setFollow(event.target.checked)}
        />
        {t('userlayers.follow', 'Follow on the map')}
      </label>
    </div>
  )
}

/** ▸ opens the pieces of work: the steps are then their changes, one by one. */
function OpenPiece({ ws: { timeline } }: { ws: Workspace }) {
  const { byChange } = timeline
  const title = byChange
    ? t('userlayers.by-piece', 'By piece of work: one person’s changes together')
    : t('userlayers.by-change', 'Change by change')
  return (
    <ActionButton
      className="oim-ul-icon"
      title={title}
      aria-label={title}
      aria-expanded={byChange}
      onClick={() => timeline.setByChange(!byChange)}
    >
      {byChange ? '▾' : '▸'}
    </ActionButton>
  )
}

/** When the change at a position was saved. */
function timeOf({ playback }: Workspace, position: number): string {
  return position ? shortTime(playback.times[position - 1]) : ''
}

/** "28 Dec, 14:02 – 28 Dec, 14:20 · Alex: 12 changes in Units", or the change itself. */
function stepWords(ws: Workspace): string {
  const { playback, timeline } = ws
  const { position, piece } = timeline
  if (!playback.changes.length) return t('userlayers.history-empty', 'Nothing saved yet.')
  if (!piece) return t('userlayers.history.start', 'Before the first change')
  const changes = playback.changes.slice(piece.from, piece.to)
  const before = playback.layersAt(piece.from)
  const isOne = changes.length === 1
  const what = isOne
    ? changeWords(changes[0], before)
    : pieceWords(changes, before, playback.layersAt(piece.to))
  const [start, end] = [timeOf(ws, piece.from + 1), timeOf(ws, piece.to)]
  const when = start === end ? end : `${start} – ${end}`
  const author = changes[0].author ? `${changes[0].author}: ` : ''
  return `${when} · ${isOne ? placeInPiece(ws, position) : ''}${author}${what}`
}

/** "3/12 · ": which change of its piece of work it is. */
function placeInPiece({ playback }: Workspace, position: number): string {
  const piece = pieceAt(playback.pieces, position)
  const size = piece ? piece.to - piece.from : 0
  return size > 1 ? `${position - piece!.from}/${size} · ` : ''
}
