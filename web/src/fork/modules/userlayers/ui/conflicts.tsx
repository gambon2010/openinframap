// Fork: the conflict window (docs/plans/archive/live-sync.md): items both you and someone
// else changed while yours waited (offline, a draft: state/settle.ts), one at a time: who changed it and when, the fields
// that differ (yours and theirs side by side), Keep mine / Take theirs, Back /
// Next, or all at once. It folds to a bar ("3 conflicts: resolve") to go on
// working; meanwhile the map shows your version, marked, and nothing is sent.
import { useState } from 'react'
import { t, tn } from '../../../core/i18n.ts'
import { type FeatureState, type LayerState, featureFields, layerFields } from '../state/merge.ts'
import type { Conflict } from '../state/reconcile.ts'
import type { Store } from '../state/store.ts'

/** A field's name for people. */
export function fieldLabel(field: string): string {
  if (field === 'deleted') return t('userlayers.conflict.deleted', 'Deleted')
  if (field === 'geometry') return t('userlayers.conflict.position', 'Position')
  if (field === 'layer') return t('userlayers.conflict.layer', 'Layer')
  if (field === 'name') return t('userlayers.conflict.name', 'Name')
  if (field.startsWith('modifiers.'))
    return t('userlayers.conflict.detail', 'Detail {{key}}', { key: field.slice(10) })
  if (field.startsWith('sidc.')) {
    const part = field.slice(5)
    return (
      {
        identity: t('userlayers.conflict.identity', 'Identity (friend, hostile...)'),
        status: t('userlayers.conflict.status', 'Status (present, planned)'),
        echelon: t('userlayers.conflict.echelon', 'Echelon, HQ, task force'),
        function: t('userlayers.conflict.function', 'Symbol')
      }[part] ?? t('userlayers.conflict.code', 'Symbol code ({{part}})', { part })
    )
  }
  const key = field.slice(field.indexOf('.') + 1)
  return (
    {
      name: t('userlayers.conflict.name', 'Name'),
      notes: t('userlayers.conflict.notes', 'Notes'),
      color: t('userlayers.conflict.colour', 'Colour'),
      size: t('userlayers.conflict.size', 'Size'),
      width: t('userlayers.conflict.width', 'Line width'),
      locked: t('userlayers.conflict.locked', 'Locked'),
      folder: t('userlayers.conflict.folder', 'Folder')
    }[key] ?? key
  )
}

/** A field's value for people. */
export function fieldValue(value: unknown): string {
  if (value === undefined || value === null || value === '') return '—'
  if (typeof value === 'object' && value && 'type' in value) {
    const g = value as GeoJSON.Geometry
    if (g.type === 'Point') return `${g.coordinates[1].toFixed(5)}, ${g.coordinates[0].toFixed(5)}`
    return t('userlayers.conflict.shape', 'its shape')
  }
  if (typeof value === 'boolean') return value ? t('userlayers.yes', 'yes') : t('userlayers.no', 'no')
  return String(value)
}

export function ConflictWindow({ store }: { store: Store }) {
  const [index, setIndex] = useState(0)
  const [folded, setFolded] = useState(false)
  const { conflicts } = store
  if (!conflicts.length) return null
  const count = conflicts.length
  const at = Math.min(index, count - 1)
  return (
    <div className="oim-ul-conflicts" role="dialog">
      {folded ? (
        <button type="button" className="oim-ul-conflicts-bar" onClick={() => setFolded(false)}>
          {tn('userlayers.conflicts-bar', '⚠ 1 conflict: resolve', '⚠ {{count}} conflicts: resolve', count)}
        </button>
      ) : (
        <>
          <div className="oim-ul-conflicts-head">
            <strong>
              {t('userlayers.conflict.title', 'Conflict {{n}} of {{count}}', { n: at + 1, count })}
            </strong>
            <button
              type="button"
              className="oim-button oim-ul-conflicts-fold"
              onClick={() => setFolded(true)}
            >
              –
            </button>
          </div>
          <ConflictDetails store={store} conflict={conflicts[at]} />
          <Move store={store} at={at} count={count} onMove={setIndex} />
        </>
      )}
    </div>
  )
}

/** What's in conflict, the fields side by side, and which to keep. */
function ConflictDetails({ store, conflict }: { store: Store; conflict: Conflict }) {
  const { title, layer } = describe(store, conflict)
  return (
    <>
      <p className="oim-ul-conflicts-what">
        <strong>{title}</strong>
        {layer && ` · ${layer}`}
        <span className="oim-ul-conflicts-who">{whoChanged(conflict)}</span>
      </p>
      <table className="oim-ul-conflicts-fields">
        <tbody>
          <tr>
            <th />
            <th>{t('userlayers.conflict.mine', 'Yours')}</th>
            <th>{t('userlayers.conflict.theirs', 'Theirs')}</th>
          </tr>
          {fieldRows(conflict).map(([field, mine, theirs]) => (
            <tr key={field}>
              <td>{fieldLabel(field)}</td>
              <td>{mine}</td>
              <td>{theirs}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="oim-ul-conflicts-choose">
        <button
          type="button"
          className="oim-button primary"
          onClick={() => store.resolve(conflict.key, 'mine')}
        >
          {t('userlayers.conflict.keep-mine', 'Keep mine')}
        </button>
        <button type="button" className="oim-button" onClick={() => store.resolve(conflict.key, 'theirs')}>
          {t('userlayers.conflict.take-theirs', 'Take theirs')}
        </button>
      </div>
    </>
  )
}

function whoChanged({ by, at }: Conflict): string {
  if (!by) return t('userlayers.conflict.someone', 'Changed by someone else while you were changing it too.')
  const when = at ? new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : ''
  return t('userlayers.conflict.by', 'Changed by {{name}} {{when}} while you were changing it too.', {
    name: by,
    when
  })
}

const isLayer = (conflict: Conflict) => conflict.key.startsWith('layer:')

/** An item's or a layer's name, and the item's layer. */
function describe(store: Store, conflict: Conflict): { title: string; layer: string } {
  const state = conflict.mine ?? conflict.theirs
  if (isLayer(conflict))
    return { title: (state as LayerState | null)?.name || t('userlayers.layer', 'Layer'), layer: '' }
  const item = state as FeatureState | null
  return {
    title: (item?.feature.properties.name as string) || t('userlayers.conflict.item', 'An item'),
    layer: item ? (store.layers.get(item.layerId)?.name ?? '') : ''
  }
}

/** The fields that differ, yours and theirs; or that one of you deleted it. */
function fieldRows(conflict: Conflict): [field: string, mine: string, theirs: string][] {
  const mine = fieldsOf(conflict, conflict.mine)
  const theirs = fieldsOf(conflict, conflict.theirs)
  if (mine && theirs)
    return conflict.fields.map((field) => [field, fieldValue(mine[field]), fieldValue(theirs[field])])
  const said = (fields: unknown) =>
    fields ? t('userlayers.conflict.changed', 'Changed') : t('userlayers.conflict.gone', 'Deleted')
  return [['deleted', said(mine), said(theirs)]]
}

function fieldsOf(conflict: Conflict, state: Conflict['mine']): Record<string, unknown> | null {
  if (!state) return null
  return isLayer(conflict) ? layerFields(state as LayerState) : featureFields(state as FeatureState)
}

interface MoveProps {
  store: Store
  at: number
  count: number
  onMove: (index: number) => void
}

/** The previous and next conflict; with several, all settled at once. */
function Move({ store, at, count, onMove }: MoveProps) {
  return (
    <div className="oim-ul-conflicts-move">
      <button type="button" className="oim-button" onClick={() => onMove((at - 1 + count) % count)}>
        ◀
      </button>
      <button type="button" className="oim-button" onClick={() => onMove((at + 1) % count)}>
        ▶
      </button>
      {count > 1 && (
        <>
          <button type="button" className="oim-button" onClick={() => store.resolveAll('mine')}>
            {t('userlayers.conflict.all-mine', 'Keep all mine')}
          </button>
          <button type="button" className="oim-button" onClick={() => store.resolveAll('theirs')}>
            {t('userlayers.conflict.all-theirs', 'Take all theirs')}
          </button>
        </>
      )}
    </div>
  )
}
