// Fork: what a line of sight's split screen (sight-panel.tsx) shows beside its chart:
// the line's four heights (changed there), the legend, the note on how the heights
// are made, what's under the chart's pointer, and with debug on the answer's numbers
// checked against themselves (sight-debug.ts).
import { useState } from 'react'
import { t } from '../../../core/i18n.ts'
import { formatDistance } from '../../../core/earth.ts'
import { DetailsLine, type DetailsRow } from '../../../ui/details.tsx'
import { useCommitted } from '../../../ui/react/committed.ts'
import { ActionButton } from '../ui/buttons.tsx'
import { checkSight, dropOf, ROUNDING } from './sight-debug.ts'
import {
  DEFAULT_SIGHT,
  lineHeightAt,
  type ProfilePoint,
  type SightResult,
  type SightSettings
} from './sight.ts'

/** The backend gives where the target is first hidden in whole metres. */
const BLOCKED_AT_ROUNDING = 1

interface SettingsProps {
  settings: SightSettings
  /** A valid change (saved on the item: the panel follows it). */
  onChange: (changes: Partial<SightSettings>) => void
}

/** The line's four heights as fields. */
export function Settings({ settings, onChange }: SettingsProps) {
  const fields: [name: keyof typeof DEFAULT_SIGHT, label: string][] = [
    ['observer', t('userlayers.sight-observer', 'Eyes above the ground (m)')],
    ['target', t('userlayers.sight-target', 'Target above the ground (m)')],
    ['trees', t('userlayers.sight-trees', 'Trees (m)')],
    ['buildings', t('userlayers.sight-buildings', 'Buildings without a height (m)')]
  ]
  return (
    <div className="oim-ul-sight-settings">
      {fields.map(([name, label]) => (
        <label key={name} className="oim-ul-sight-setting">
          <span>{label}</span>
          <HeightField
            name={name}
            metres={settings[name]}
            onChange={(metres) => onChange({ [name]: metres })}
          />
        </label>
      ))}
    </div>
  )
}

interface HeightFieldProps {
  name: string
  metres: number
  onChange: (metres: number) => void
}

function HeightField({ name, metres, onChange }: HeightFieldProps) {
  const input = useCommitted<HTMLInputElement>(String(metres), (text) => {
    const typed = Number(text)
    if (Number.isFinite(typed) && typed >= 0) onChange(typed)
  })
  return <input type="number" min={0} step={0.5} data-field={name} defaultValue={metres} ref={input} />
}

/** How the chart's heights are made, and what stands on the ground in them. */
export function sightNote(result: SightResult, settings: SightSettings): string {
  const curvature = settings.radio
    ? t(
        'userlayers.sight-note-radio',
        "Heights above or below the line: the far ground bends away for the Earth's curvature, less the radio waves' bending."
      )
    : t(
        'userlayers.sight-note-level',
        "Heights above or below the line of sight, as seen from the eyes: the far ground bends away for the Earth's curvature, less the light's bending."
      )
  const standing = result.obstacles_counted
    ? t(
        'userlayers.sight-note-counted',
        "Buildings stand as tall as OpenStreetMap says ({{buildings}} m when it doesn't), woods {{trees}} m: in France the terrain is bare ground.",
        { buildings: settings.buildings, trees: settings.trees }
      )
    : t(
        'userlayers.sight-note-in-terrain',
        'Outside France the terrain holds trees and buildings itself: none added.'
      )
  return `${curvature} ${standing}`
}

export function Legend({ radio }: { radio: boolean }) {
  const keys: [name: string, label: string][] = [
    ['clear', t('userlayers.sight-key-clear', 'line clear')],
    ['through-trees', t('userlayers.sight-key-through-trees', 'through trees')],
    ['blocked', t('userlayers.sight-key-blocked', 'line blocked')],
    ['ground', t('userlayers.sight-key-ground', 'ground')],
    ['building', t('userlayers.sight-key-building', 'buildings')],
    ['trees', t('userlayers.sight-key-trees', 'trees')]
  ]
  if (radio) keys.push(['clear-zone', t('userlayers.sight-key-clear-zone', 'to keep clear for the radio')])
  return (
    <div className="oim-ul-sight-legend">
      {keys.map(([name, label]) => (
        <span key={name} className="oim-ul-sight-key">
          <i className={`oim-ul-sight-key-${name}`} />
          {label}
        </span>
      ))}
    </div>
  )
}

/** What's under the pointer: how far, the ground's height, what stands there; with
 * debug on, the heights the answer used there too. */
export function describe(point: ProfilePoint, result: SightResult, debugging: boolean): string {
  const [distance, ground, seen, standing, kind, apparent] = point
  const parts = [formatDistance(distance)]
  if (ground !== null)
    parts.push(t('userlayers.sight-ground-at', 'ground {{height}} m', { height: Math.round(ground) }))
  if (kind === 'building')
    parts.push(t('userlayers.sight-building-at', 'building {{height}} m', { height: Math.round(standing) }))
  if (kind === 'trees')
    parts.push(t('userlayers.sight-trees-at', 'trees {{height}} m', { height: Math.round(standing) }))
  parts.push(seen ? t('userlayers.sight-seen-here', 'seen') : t('userlayers.sight-hidden-here', 'hidden'))
  if (debugging) {
    const line = lineHeightAt(result, distance)
    const drop = dropOf(point)
    parts.push(
      `top seen ${metres(apparent)} · lowered ${metres(drop)} · line ${metres(line)} · above the line ${metres(
        apparent !== null && line !== null ? apparent - line : null
      )}`
    )
  }
  return parts.join(' · ')
}

interface DebugSectionProps {
  result: SightResult
  settings: SightSettings
}

/** The answer's numbers and its checks (debug on): raw, in the backend's words. */
export function DebugSection({ result, settings }: DebugSectionProps) {
  return (
    <section className="oim-ul-sight-debug">
      <h4>{t('debug.details', 'Debug info')}</h4>
      <table className="item_info">
        <tbody>
          {debugRows(result, settings).map(([label, value]) => (
            <DetailsLine key={label} label={label} value={value} />
          ))}
        </tbody>
      </table>
      <CopyAnswer result={result} />
    </section>
  )
}

function CopyAnswer({ result }: { result: SightResult }) {
  const [said, setSaid] = useState(t('userlayers.sight-copy', 'Copy the answer (JSON)'))
  // The clipboard can be refused (not a secure page): the button says so.
  const copy = () =>
    void navigator.clipboard.writeText(JSON.stringify(result)).then(
      () => setSaid(t('userlayers.sight-copied', 'Copied')),
      () => setSaid(t('userlayers.sight-copy-failed', 'Copying refused by the browser'))
    )
  return <ActionButton onClick={copy}>{said}</ActionButton>
}

function debugRows(result: SightResult, settings: SightSettings): DetailsRow[] {
  const check = checkSight(result)
  const flag = (ok: boolean) => (ok ? ' ✓' : ' ✗')
  const dropOk = check.worstDropError <= ROUNDING
  const marginOk =
    check.margin === null || result.margin === null || Math.abs(check.margin - result.margin) <= ROUNDING
  const blockOk =
    result.target_seen === true ||
    (check.firstHiding !== null &&
      result.blocked_at !== null &&
      Math.abs(check.firstHiding - result.blocked_at) <= BLOCKED_AT_ROUNDING)
  return [
    ['settings', JSON.stringify(settings)],
    ['eye, target_top', `${metres(result.eye)}, ${metres(result.target_top)}`],
    ['target_seen, blocked_by', `${result.target_seen}, ${result.blocked_by}`],
    [
      'blocked_at · from the profile',
      `${metres(result.blocked_at)} · ${metres(check.firstHiding)}${flag(blockOk)}`
    ],
    ['margin · from the profile', `${metres(result.margin)} · ${metres(check.margin)}${flag(marginOk)}`],
    [
      'curvature',
      `${result.curvature.coefficient.toFixed(5)} × d² / (2 × ${result.curvature.earth_radius} m)`
    ],
    ['lowered at the target · formula', `${metres(check.dropAtEnd)} · ${metres(check.dropAtEndExpected)}`],
    ['worst lowering error', `${check.worstDropError.toFixed(2)} m${flag(dropOk)}`],
    ['samples · spacing', `${check.samples} · ${check.spacing.toFixed(1)} m`],
    ['obstacles_counted, through_trees', `${result.obstacles_counted}, ${result.through_trees}`]
  ]
}

function metres(value: number | null): string {
  return value === null ? '–' : `${value.toFixed(1)} m`
}
