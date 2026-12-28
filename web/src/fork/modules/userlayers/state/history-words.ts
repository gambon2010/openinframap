// Fork: My layers' history in words, for the bar of the past (ui/timeline-bar.tsx): what a
// change did, and what a piece of work was.
import { fieldName } from '../model/fields.ts'
import { t, tn } from '../../../core/i18n.ts'
import type { SavedChange, SavedState, UserFeature, UserLayer } from '../model/model.ts'
import { kindOf } from '../kinds/index.ts'
import { statusWords } from '../model/status.ts'
import type { FeatureStatus } from '../model/status.types.ts'
import { FIELDS } from '../model/fields.constants.ts'
import { ECHELONS, IDENTITIES, STATUSES } from '../model/sidc.constants.ts'
import { findFeature } from './reconcile.ts'

type Layers = Map<string, UserLayer>
/** Layers named in a piece of work, the others counted. */
const NAMED = 2

function featureLabel(feature: SavedState | null | undefined): string {
  const p = feature?.properties
  if (!p) return t('userlayers.feature', 'a feature')
  const label = p.modifiers?.['T'] || p.name
  const name = label ? ` "${label}"` : ''
  const kind = kindOf(p)
  const item = { geometry: feature?.geometry as GeoJSON.Geometry, properties: p }
  // Unnamed symbols and graphics: what they are.
  return `${kind.noun(item)}${name || (kind.military ? ` (${kind.what(item)})` : '')}`
}

const label = (list: [string, string][], code: string) => list.find(([c]) => c === code)?.[1] ?? code

/**
 * What changed between two versions of a feature, in words ("status: Planned →
 * Present", "higher formation", "moved"). Empty if nothing that's shown changed.
 */
export function changedFields(before: SavedState | null | undefined, after: SavedState): string[] {
  const a = before?.properties ?? ({} as UserFeature['properties'])
  const b = after.properties ?? ({} as UserFeature['properties'])
  const out: string[] = []
  if (a.sidc && b.sidc && a.sidc !== b.sidc) {
    if (a.sidc[1] !== b.sidc[1])
      out.push(
        `${t('userlayers.f.identity', 'identity')}: ${label(IDENTITIES, a.sidc[1])} → ${label(IDENTITIES, b.sidc[1])}`
      )
    if (a.sidc[3] !== b.sidc[3])
      out.push(
        `${t('userlayers.f.status', 'status')}: ${label(STATUSES, a.sidc[3])} → ${label(STATUSES, b.sidc[3])}`
      )
    if (a.sidc[11] !== b.sidc[11] && b.sidc[0] === 'S')
      out.push(
        `${t('userlayers.f.echelon', 'echelon')}: ${label(ECHELONS, a.sidc[11])} → ${label(ECHELONS, b.sidc[11])}`
      )
    if (a.sidc.slice(4, 10) !== b.sidc.slice(4, 10)) out.push(t('userlayers.f.symbol', 'symbol'))
  }
  const keys = new Set([...Object.keys(a.modifiers ?? {}), ...Object.keys(b.modifiers ?? {})])
  for (const key of keys) {
    if ((a.modifiers?.[key] ?? '') !== (b.modifiers?.[key] ?? '')) {
      const field = FIELDS.find((f) => f.key === key)
      out.push((field ? fieldName(field) : key).toLowerCase())
    }
  }
  out.push(...changedStatus(a.status, b.status))
  for (const [key, text] of [
    ['name', 'name'],
    ['notes', 'notes'],
    ['color', 'colour'],
    ['size', 'size'],
    ['width', 'line width'],
    ['valid_from', 'from'],
    ['valid_to', 'until']
  ] as const) {
    if (a[key] !== b[key]) out.push(t(`userlayers.changed.${key}`, text))
  }
  if (
    before?.geometry &&
    after.geometry &&
    JSON.stringify(before.geometry) !== JSON.stringify(after.geometry)
  )
    out.push(t('userlayers.changed.moved', 'moved'))
  return [...new Set(out)]
}

/** What changed in a status: "Damaged → Destroyed, not confirmed", "seen at". */
function changedStatus(before: FeatureStatus | undefined, after: FeatureStatus | undefined): string[] {
  if (!before || !after) return []
  const [was, is] = [statusWords(before), statusWords(after)]
  if (was !== is) return [`${was} → ${is}`]
  return before.seen_at === after.seen_at ? [] : [t('userlayers.changed.seen-at', 'seen at')]
}

/** What a change did, given the layers as they were before it. */
export function changeWords(change: SavedChange, before: Layers): string {
  const layer = before.get(change.layer_id)?.name ?? ''
  const item = change.feature_id ? findFeature(before, change.feature_id)?.feature : undefined
  switch (change.op) {
    case 'layer_create':
      return t('userlayers.history.layer-create', 'Made the layer "{{name}}"', {
        name: change.after?.name ?? ''
      })
    case 'layer_update':
      return t('userlayers.history.layer-update', 'Changed the layer "{{name}}"', {
        name: change.after?.name ?? layer
      })
    case 'layer_delete':
      return t('userlayers.history.layer-delete', 'Deleted the layer "{{name}}"', { name: layer })
    case 'feature_create':
      return t('userlayers.history.feature-create', 'Added {{what}} to "{{layer}}"', {
        what: featureLabel(change.after),
        layer
      })
    case 'feature_update': {
      const what = featureLabel(change.after)
      const fields = changedFields(item, change.after ?? {})
      const changed = t('userlayers.history.feature-update', 'Changed {{what}}', { what })
      return fields.length ? `${changed}: ${fields.join(', ')}` : changed
    }
    default:
      return t('userlayers.history.feature-delete', 'Deleted {{what}}', { what: featureLabel(item) })
  }
}

/** A piece of work: "12 changes in Units", from the layers before and after it. */
export function pieceWords(changes: SavedChange[], before: Layers, after: Layers): string {
  const ids = [...new Set(changes.map((change) => change.layer_id))]
  // One made and deleted meanwhile: its name from its changes.
  const madeAs = (id: string) => changes.find((change) => change.layer_id === id && change.after?.name)
  const names = ids.map((id) => (after.get(id) ?? before.get(id) ?? madeAs(id)?.after)?.name ?? '?')
  const others = names.length > NAMED ? ` +${names.length - NAMED}` : ''
  return tn(
    'userlayers.history.piece',
    '{{count}} change in {{layers}}',
    '{{count}} changes in {{layers}}',
    changes.length,
    { layers: names.slice(0, NAMED).join(', ') + others }
  )
}
