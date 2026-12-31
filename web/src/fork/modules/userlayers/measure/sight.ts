// Fork: a line of sight (a measurement of the kind "sight", kinds/measure.tsx): whether
// the target is seen from the observer over the terrain, and the ground's profile
// between them, with the buildings and trees on it, from the backend
// (web-backend/src/fork/terrain/sight.py: curvature less refraction, as GDAL's
// viewshed). On the map and the chart the line is green where it passes over
// everything, yellow where only trees rise above it, red where the ground or a
// building does. The profile is drawn by
// sight-chart.tsx, in the split screen (sight-panel.tsx).
import { SIGHT_URL } from '../../../config.ts'
import { DEFAULT_BUILDING_HEIGHT_M } from '../../../core/buildings.ts'
import type { LngLat } from '../../../core/earth.ts'
import type { FeatureProps } from '../model/model.ts'
import type { RadioFigures } from '../radio/settings.ts'

/** What a line of sight's answer depends on beside its two points: the eyes and the
 * target above the ground (GDAL's defaults 2 and 0: a person standing, a person to
 * see), and the heights taken where the map gives none: woods (the background map
 * has no tree heights), buildings without one. Metres. */
export interface SightSettings {
  observer: number
  target: number
  trees: number
  buildings: number
  /** A radio at the observer's end: the line is then as radio waves go, not light. */
  radio?: RadioFigures
}

export const DEFAULT_SIGHT: Omit<SightSettings, 'radio'> = {
  observer: 2,
  target: 0,
  trees: 15,
  buildings: DEFAULT_BUILDING_HEIGHT_M
}

/** A line of sight item's settings, its own or the defaults. */
export function sightSettingsOf(
  properties: Pick<FeatureProps, 'radio'> & Record<string, unknown>
): SightSettings {
  const of = (field: keyof typeof DEFAULT_SIGHT) => {
    const value = Number(properties[field] ?? DEFAULT_SIGHT[field])
    return Number.isFinite(value) && value >= 0 ? value : DEFAULT_SIGHT[field]
  }
  const heights = {
    observer: of('observer'),
    target: of('target'),
    trees: of('trees'),
    buildings: of('buildings')
  }
  return properties.radio ? { ...heights, radio: properties.radio as RadioFigures } : heights
}

/** A point along the line: metres from the observer, the ground's height (null: no
 * terrain), whether the observer sees the ground there, what stands on it (metres,
 * and "building", "trees" or ""), and its top as seen from the eye (lowered for the
 * Earth's curvature less refraction: the chart draws these, as the answer used them). */
export type ProfilePoint = [
  distance: number,
  ground: number | null,
  seen: boolean,
  standing: number,
  standingKind: '' | 'building' | 'trees',
  apparent: number | null
]

type Blocker = 'ground' | 'building' | 'trees'

export interface SightResult {
  /** null: no terrain under one of the ends. */
  target_seen: boolean | null
  /** Metres from the observer to the first solid thing hiding the target (the ground,
   * a building; the first trees if only trees hide it). */
  blocked_at: number | null
  blocked_by: Blocker | null
  /** Metres the eye's line to the target passes over the highest thing between
   * (negative: that thing rises above it, by that much). */
  margin: number | null
  /** The eye's height, and the target's top as seen from it (metres). */
  eye: number | null
  target_top: number | null
  /** Whether trees and buildings were added (only where the terrain is bare ground:
   * France). */
  obstacles_counted: boolean
  /** Hidden only by trees: it may still be seen. */
  through_trees: boolean
  /** How the far heights were lowered: coefficient × distance² / (2 × radius). */
  curvature: { coefficient: number; earth_radius: number }
  profile: ProfilePoint[]
}

/** Answers asked or had, by sightKey: the card, the map and the profile ask once. */
const answers = new Map<string, Promise<SightResult | null>>()

/** A line of sight's answer, asked once for its points and settings. */
export function sightAnswer(from: LngLat, to: LngLat, settings: SightSettings): Promise<SightResult | null> {
  const key = sightKey(from, to, settings)
  let answer = answers.get(key)
  if (!answer) {
    answer = fetchSight(from, to, settings)
    answers.set(key, answer)
    // Not kept when it failed: asked again next time (offline for a moment).
    void answer.then((found) => {
      if (!found) answers.delete(key)
    })
  }
  return answer
}

/** Where along the line a distance from the observer is (the backend samples the line
 * straight between the two points). */
export function pointAlong(from: LngLat, to: LngLat, distance: number, length: number): LngLat {
  const f = length ? distance / length : 0
  return [from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f]
}

/** The line of sight from the backend; null if it can't be had (offline). */
async function fetchSight(from: LngLat, to: LngLat, settings: SightSettings): Promise<SightResult | null> {
  const query = new URLSearchParams({
    from: `${from[0].toFixed(6)},${from[1].toFixed(6)}`,
    to: `${to[0].toFixed(6)},${to[1].toFixed(6)}`,
    observer: String(settings.observer),
    target: String(settings.target),
    trees: String(settings.trees),
    buildings: String(settings.buildings),
    ...(settings.radio ? { radio: '1' } : {})
  })
  try {
    const response = await fetch(`${SIGHT_URL}?${query}`)
    return response.ok ? ((await response.json()) as SightResult) : null
  } catch {
    return null
  }
}

/** The height of the eye's straight line to the target a distance along (as seen from
 * the eye, as the answer's heights; null: no terrain at an end). */
export function lineHeightAt(result: SightResult, distance: number): number | null {
  if (result.eye === null || result.target_top === null) return null
  const length = result.profile[result.profile.length - 1]?.[0] || 1
  return result.eye + ((result.target_top - result.eye) * distance) / length
}

/** Along a line of sight, where the eye's line passes: over everything ("clear"),
 * through trees only ("trees": a signal may get through, a gap may show the target),
 * or under the ground or a building ("blocked"). */
type LineState = 'clear' | 'trees' | 'blocked'

/** The colours each is drawn in (as on its profile: the fork's success, caution and
 * error colours, ui/panel.css). */
export const LINE_COLOURS: Record<LineState, string> = {
  clear: '#1b7a33',
  trees: '#c98a00',
  blocked: '#b3261e'
}

/** Where the eye's straight line to the target passes at a sample (both as seen from
 * the eye: the answer's own heights). */
export function lineStateAt(result: SightResult, point: ProfilePoint): LineState {
  const [distance, , , standing, kind, apparent] = point
  const line = lineHeightAt(result, distance)
  if (apparent === null || line === null || apparent <= line) return 'clear'
  const solidTop = kind === 'trees' ? apparent - standing : apparent
  return solidTop <= line ? 'trees' : 'blocked'
}

/** A stretch of the line in one state, in metres from the observer. */
interface SightRun {
  state: LineState
  start: number
  end: number
}

/** The line from observer to target cut where its state changes, each run starting
 * where the last ended; left out where there's no terrain. */
export function sightRuns(result: SightResult): SightRun[] {
  const runs: SightRun[] = []
  let current: SightRun | null = null
  for (const point of result.profile) {
    const [distance, ground] = point
    if (ground === null) {
      current = null
      continue
    }
    const state = lineStateAt(result, point)
    if (current && current.state === state) {
      current.end = distance
      continue
    }
    current = { state, start: current ? current.end : distance, end: distance }
    runs.push(current)
  }
  return runs.filter((run) => run.end > run.start)
}

/** The runs to draw: trees and blocked ones at least `least` metres long (widened
 * about their middle, within the line: a break a few metres long on a long line is
 * seen at a glance), drawn after the clear ones and the blocked last, so on top. */
export function noticeableRuns(runs: SightRun[], least: number): SightRun[] {
  const length = Math.max(0, ...runs.map((run) => run.end))
  const widen = (run: SightRun) => widenedRun(run, least, length)
  const inState = (state: LineState) => runs.filter((run) => run.state === state)
  return [...inState('clear'), ...inState('trees').map(widen), ...inState('blocked').map(widen)]
}

function widenedRun(run: SightRun, least: number, length: number): SightRun {
  const missing = least - (run.end - run.start)
  if (missing <= 0) return run
  const start = Math.min(Math.max(run.start - missing / 2, 0), Math.max(length - least, 0))
  return { ...run, start, end: Math.min(start + least, length) }
}

/** The runs as lines on the map (the backend samples the line straight between the
 * two points: a run a fraction of the length along is that fraction of the way). */
export function sightStretches(
  from: LngLat,
  to: LngLat,
  result: SightResult,
  least = 0
): { points: LngLat[]; state: LineState }[] {
  const length = result.profile[result.profile.length - 1]?.[0] || 1
  const at = (distance: number) => pointAlong(from, to, distance, length)
  return noticeableRuns(sightRuns(result), least).map((run) => ({
    points: [at(run.start), at(run.end)],
    state: run.state
  }))
}

/** What a line of sight's answer depends on: its two points and its settings. */
export function sightKey(from: LngLat, to: LngLat, settings: SightSettings): string {
  const { observer, target, trees, buildings, radio } = settings
  return [...from, ...to, observer, target, trees, buildings, radio ? 'radio' : 'light'].join(',')
}
