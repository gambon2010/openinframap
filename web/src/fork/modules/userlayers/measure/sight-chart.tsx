// Fork: a line of sight's profile as a chart (the split screen: sight-panel.tsx),
// turned so the eye's line to the target is level: heights are metres above or below
// that line, so whatever rises above it shows at once however long the line. The
// ground and what stands on it (buildings grey, trees green) are as seen from the
// eye, the Earth's curvature in them as in the answer (sight.ts): the far ground
// bends away. The line dashed, green where it passes over everything, yellow where
// only trees rise above it, red where the ground or a building does, where the target is first hidden, and axes in metres
// and kilometres. Hovering it says where along the line (onPoint: the sample under
// the pointer, null when it leaves).
// Drawn by hand in SVG: polygons, lines and ticks a chart library would only wrap.
import { Fragment, type PointerEvent, useEffect, useMemo, useState } from 'react'
import { clamp } from '../../../core/math.ts'
import { t } from '../../../core/i18n.ts'
import { formatDistance } from '../../../core/earth.ts'
import { clearZone } from '../radio/link.ts'
import { lineHeightAt, noticeableRuns, sightRuns, type ProfilePoint, type SightResult } from './sight.ts'
import { NOTICEABLE_PIXELS } from './sight.constants.ts'

const WIDTH = 1000
const HEIGHT = 520
const LEFT = 64
const RIGHT = 16
const TOP = 16
const BOTTOM = 40
/** Room for half of the hidden place's label, and what's left beside it at the edge. */
const LABEL_HALF_WIDTH = 80
const LABEL_MARGIN = 4
/** About this many ticks along each axis. */
const TICKS = 6
/** The clear zone's outline is drawn with this many points each side. */
const ZONE_POINTS = 60
/** ← and → cross the line in this many steps. */
const KEY_STEPS = 200

/** A sample with terrain, its heights above the eye's line to the target (negative:
 * below it), as seen from the eye. */
interface Known {
  point: ProfilePoint
  distance: number
  ground: number
  top: number // the surface's top: the ground and what stands on it
}

interface SightChartProps {
  result: SightResult
  /** A radio's frequency: the zone to keep clear for it is drawn. */
  megahertz?: number
  onPoint: (point: ProfilePoint | null) => void
}

export function SightChart({ result, megahertz, onPoint }: SightChartProps) {
  const { known, scale, length } = useMemo(() => {
    const samples = knownSamples(result)
    const lineLength = result.profile[result.profile.length - 1]?.[0] || 1
    return { known: samples, length: lineLength, scale: chartScale(samples, lineLength) }
  }, [result])
  // Drawn once: only the cursor moves.
  const drawing = useMemo(
    () => (
      <>
        <Axes scale={scale} length={length} />
        <Ground known={known} scale={scale} />
        {megahertz && <ClearZone scale={scale} length={length} megahertz={megahertz} />}
        <RayLine result={result} scale={scale} />
        <BlockMark result={result} known={known} scale={scale} />
      </>
    ),
    [result, known, scale, length, megahertz]
  )
  const { shown, show } = useCursor(known, onPoint)
  const pointed = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - box.left) / box.width) * WIDTH
    const sample = nearest(known, scale, x)
    if (sample) show(known.indexOf(sample))
  }
  return (
    <svg
      className="oim-ul-sight-chart"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      onPointerMove={pointed}
      onPointerLeave={() => show(null)}
    >
      {drawing}
      {shown && <Cursor x={scale.x(shown.distance)} y={scale.y(shown.top)} />}
    </svg>
  )
}

/** The sample shown: pointed at, or moved to with ← and → (Shift: one sample at a
 * time); `onPoint` told (the panel's readout and the map follow). */
function useCursor(known: Known[], onPoint: SightChartProps['onPoint']) {
  const [index, setIndex] = useState<number | null>(null)
  const show = (next: number | null) => {
    setIndex(next)
    onPoint(next === null ? null : known[next].point)
  }
  // Added again at each drawing, for the sample shown now.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const next = steppedSample(index, known.length, event)
      if (next === undefined) return
      event.preventDefault()
      event.stopPropagation()
      show(next)
    }
    // Before the map, which pans with the arrows.
    document.addEventListener('keydown', onKey, { capture: true })
    return () => document.removeEventListener('keydown', onKey, { capture: true })
  })
  return { shown: index === null ? undefined : known[index], show }
}

function Cursor({ x, y }: { x: number; y: number }) {
  return (
    <>
      <line className="oim-ul-sight-cursor" x1={x} x2={x} y1={TOP} y2={HEIGHT - BOTTOM} />
      <circle className="oim-ul-sight-cursor-dot" cx={x} cy={y} r={5} />
    </>
  )
}

function knownSamples(result: SightResult): Known[] {
  const known: Known[] = []
  for (const point of result.profile) {
    const [distance, ground, , standing, , apparent] = point
    const line = lineHeightAt(result, distance)
    if (ground === null || apparent === null || line === null) continue
    const top = apparent - line
    known.push({ point, distance, ground: top - standing, top })
  }
  return known
}

interface Scale {
  x: (distance: number) => number
  y: (height: number) => number
  low: number
  high: number
}

function chartScale(known: Known[], length: number): Scale {
  // The line itself (0) always in the chart.
  const heights = [0, ...known.map((k) => k.ground), ...known.map((k) => k.top)]
  const lowest = Math.min(...heights)
  const highest = Math.max(...heights)
  const pad = (highest - lowest) * 0.05 || 1
  const low = lowest - pad
  const high = highest + pad
  return {
    x: (d) => LEFT + (d / length) * (WIDTH - LEFT - RIGHT),
    y: (h) => HEIGHT - BOTTOM - ((h - low) / (high - low)) * (HEIGHT - TOP - BOTTOM),
    low,
    high
  }
}

/** A round step for about TICKS ticks over a range: 1, 2 or 5 times a power of ten. */
export function niceStep(range: number): number {
  const rough = range / TICKS
  const power = 10 ** Math.floor(Math.log10(rough))
  const steps = [1, 2, 5, 10].map((m) => m * power)
  return steps.find((step) => step >= rough) ?? 10 * power
}

/** The round values from `low` to `high`, `step` apart. */
function ticks(low: number, high: number, step: number): number[] {
  const values: number[] = []
  for (let value = Math.ceil(low / step) * step; value <= high; value += step) values.push(value)
  return values
}

function Axes({ scale, length }: { scale: Scale; length: number }) {
  return (
    <>
      {ticks(scale.low, scale.high, niceStep(scale.high - scale.low)).map((height) => (
        <Fragment key={`height ${height}`}>
          <line
            className="oim-ul-sight-grid"
            x1={LEFT}
            x2={WIDTH - RIGHT}
            y1={scale.y(height)}
            y2={scale.y(height)}
          />
          <text className="oim-ul-sight-tick" x={LEFT - 6} y={scale.y(height) + 4} textAnchor="end">
            {signedMetres(height)}
          </text>
        </Fragment>
      ))}
      {ticks(0, length, niceStep(length)).map((distance) => (
        <Fragment key={`distance ${distance}`}>
          <line
            className="oim-ul-sight-grid"
            x1={scale.x(distance)}
            x2={scale.x(distance)}
            y1={TOP}
            y2={HEIGHT - BOTTOM}
          />
          <text
            className="oim-ul-sight-tick"
            x={scale.x(distance)}
            y={HEIGHT - BOTTOM + 18}
            textAnchor="middle"
          >
            {formatDistance(distance)}
          </text>
        </Fragment>
      ))}
    </>
  )
}

/** "+50 m", "0 m", "−120 m": above or below the line. */
function signedMetres(height: number): string {
  const metres = Math.round(height)
  if (metres > 0) return `+${metres} m`
  if (metres < 0) return `−${-metres} m`
  return '0 m'
}

interface ShapesProps {
  known: Known[]
  scale: Scale
}

/** The ground, and what stands on it: a shape per run of the same kind. */
function Ground({ known, scale }: ShapesProps) {
  const surface = outline(known, scale, 'ground')
  const first = scale.x(known[0]?.distance ?? 0)
  const last = scale.x(known[known.length - 1]?.distance ?? 0)
  const base = scale.y(scale.low)
  return (
    <>
      <polygon className="oim-ul-sight-ground" points={`${first},${base} ${surface} ${last},${base}`} />
      {standingRuns(known).map((run) => (
        <polygon
          key={run[0].distance}
          className={`oim-ul-sight-${run[0].point[4]}`}
          points={`${outline(run, scale, 'top')} ${outline([...run].reverse(), scale, 'ground')}`}
        />
      ))}
      <polyline className="oim-ul-sight-ground-top" points={surface} />
    </>
  )
}

function outline(samples: Known[], scale: Scale, height: 'ground' | 'top'): string {
  return samples.map((k) => `${scale.x(k.distance)},${scale.y(k[height])}`).join(' ')
}

interface ClearZoneProps {
  scale: Scale
  length: number
  megahertz: number
}

/** Around the line, what a radio needs clear (radio/link.ts), cut to the chart. */
function ClearZone({ scale, length, megahertz }: ClearZoneProps) {
  const distances = Array.from({ length: ZONE_POINTS + 1 }, (_, i) => (i / ZONE_POINTS) * length)
  const edge = (side: 1 | -1) =>
    distances.map((distance) => {
      const height = clamp(side * clearZone(distance, length, megahertz), scale.low, scale.high)
      return `${scale.x(distance)},${scale.y(height)}`
    })
  return (
    <polygon className="oim-ul-sight-clear-zone" points={[...edge(1), ...edge(-1).reverse()].join(' ')} />
  )
}

/** Buildings and trees: the samples of each, one after the other. */
function standingRuns(known: Known[]): Known[][] {
  const runs: Known[][] = []
  let before: Known['point'][4] = ''
  for (const sample of known) {
    const kind = sample.point[4]
    if (kind && kind === before) runs[runs.length - 1].push(sample)
    else if (kind) runs.push([sample])
    before = kind
  }
  return runs
}

/** The eye's line to the target, level at 0, in runs of one state (clear, through
 * trees, blocked), the short trees and blocked ones widened to be seen. */
function RayLine({ result, scale }: { result: SightResult; scale: Scale }) {
  const metresPerUnit = 1 / (scale.x(1) - scale.x(0))
  return noticeableRuns(sightRuns(result), NOTICEABLE_PIXELS * metresPerUnit).map((run) => (
    <line
      key={run.start}
      className={`oim-ul-sight-line-${run.state}`}
      x1={scale.x(run.start)}
      x2={scale.x(run.end)}
      y1={scale.y(0)}
      y2={scale.y(0)}
    />
  ))
}

/** Its label centred over a mark; by the right edge, ending there (it was cut off). */
function labelPlace(x: number): { x: number; textAnchor: 'middle' | 'end' } {
  const edge = WIDTH - LABEL_MARGIN
  return x + LABEL_HALF_WIDTH > edge ? { x: edge, textAnchor: 'end' } : { x, textAnchor: 'middle' }
}

/** Where the target is first hidden: a mark on what hides it. */
function BlockMark({ result, known, scale }: ShapesProps & { result: SightResult }) {
  const blockedAt = result.blocked_at
  if (blockedAt === null || !known.length) return null
  const at = known.reduce((best, k) =>
    Math.abs(k.distance - blockedAt) < Math.abs(best.distance - blockedAt) ? k : best
  )
  const [x, y] = [scale.x(at.distance), scale.y(at.top)]
  return (
    <>
      <circle className="oim-ul-sight-block" cx={x} cy={y} r={7} />
      <text className="oim-ul-sight-block-label" y={y - 12} {...labelPlace(x)}>
        {t('userlayers.sight-blocked-here', 'Hidden from here')}
      </text>
    </>
  )
}

/** The sample ← or → leads to (a two-hundredth of the line; with Shift, the next
 * sample), from the start or end when none is shown; undefined for any other key, or
 * while typing. */
export function steppedSample(shown: number | null, count: number, event: KeyboardEvent): number | undefined {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return undefined
  if ((event.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]'))
    return undefined
  if (!count) return undefined
  const forward = event.key === 'ArrowRight'
  if (shown === null) return forward ? 0 : count - 1
  const step = event.shiftKey ? 1 : Math.max(1, Math.round(count / KEY_STEPS))
  return clamp(shown + (forward ? step : -step), 0, count - 1)
}

/** The sample nearest an x on the chart (the samples are in order: a binary search). */
function nearest(known: Known[], scale: Scale, x: number): Known | undefined {
  let low = 0
  let high = known.length - 1
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (scale.x(known[middle].distance) < x) low = middle
    else high = middle
  }
  const [a, b] = [known[low], known[high]]
  if (!a || !b) return a ?? b
  return Math.abs(scale.x(a.distance) - x) <= Math.abs(scale.x(b.distance) - x) ? a : b
}
