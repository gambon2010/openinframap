// Fork: what two computers changed without knowing of each other (state/to-check.ts), one
// at a time at the bottom of the map, in the conflict window's look (conflicts.css): what
// stayed, what didn't, and which is right. It starts folded: nothing waits for it.
import { useState } from 'react'
import { t, tn } from '../../../core/i18n.ts'
import { useChanges } from '../../../ui/react/use-changes.ts'
import type { Mark } from '../state/to-check.ts'
import { fieldLabel, fieldValue } from './conflicts.tsx'
import type { Workspace } from './workspace.tsx'

export function ToCheckWindow({ ws }: { ws: Workspace }) {
  useChanges(ws.toCheck)
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)
  const { marks } = ws.toCheck
  if (!marks.length) return null
  const at = Math.min(index, marks.length - 1)
  if (!open)
    return (
      <div className="oim-ul-conflicts" role="dialog">
        <button type="button" className="oim-ul-conflicts-bar" onClick={() => setOpen(true)}>
          {tn(
            'userlayers.to-check-bar',
            '1 change to check, made on two computers',
            '{{count}} changes to check, made on two computers',
            marks.length
          )}
        </button>
      </div>
    )
  return (
    <div className="oim-ul-conflicts" role="dialog">
      <div className="oim-ul-conflicts-head">
        <strong>
          {t('userlayers.to-check-title', 'To check: {{n}} of {{count}}', { n: at + 1, count: marks.length })}
        </strong>
        <button type="button" className="oim-button oim-ul-conflicts-fold" onClick={() => setOpen(false)}>
          –
        </button>
      </div>
      <MarkDetails key={marks[at].id} ws={ws} mark={marks[at]} />
      {marks.length > 1 && (
        <div className="oim-ul-conflicts-move">
          <button type="button" className="oim-button" onClick={() => setIndex((at || marks.length) - 1)}>
            ◀
          </button>
          <button type="button" className="oim-button" onClick={() => setIndex((at + 1) % marks.length)}>
            ▶
          </button>
        </div>
      )}
    </div>
  )
}

function MarkDetails({ ws, mark }: { ws: Workspace; mark: Mark }) {
  const [error, setError] = useState('')
  const layer = ws.store.layers.get(mark.layer_id)
  const item = mark.feature_id ? layer?.features.get(mark.feature_id) : undefined
  const settle = (putBack: boolean) => {
    ws.toCheck.settle(mark, putBack).catch((reason: Error) => setError(reason.message))
  }
  const deleted = mark.field === 'deleted'
  return (
    <>
      <p className="oim-ul-conflicts-what">
        <strong>{item?.properties.name || layer?.name || t('userlayers.conflict.item', 'An item')}</strong>
        {item && layer && ` · ${layer.name}`}
        <span className="oim-ul-conflicts-who">
          {deleted
            ? t('userlayers.to-check-deleted', 'Deleted on one computer, changed on another: it stayed.')
            : t('userlayers.to-check-both', 'Changed on two computers at once: the later stayed.')}
        </span>
      </p>
      <table className="oim-ul-conflicts-fields">
        <tbody>
          <tr>
            <th />
            <th>{t('userlayers.to-check-kept', 'Stayed')}</th>
            <th>{t('userlayers.to-check-other', 'The other')}</th>
          </tr>
          <tr>
            <td>{fieldLabel(mark.field)}</td>
            <td>
              {deleted ? t('userlayers.conflict.changed', 'Changed') : fieldValue(mark.kept)}
              <span className="oim-ul-conflicts-who">{mark.kept_by}</span>
            </td>
            <td>
              {deleted ? t('userlayers.conflict.gone', 'Deleted') : fieldValue(mark.other)}
              <span className="oim-ul-conflicts-who">{mark.other_by}</span>
            </td>
          </tr>
        </tbody>
      </table>
      <div className="oim-ul-conflicts-choose">
        <button type="button" className="oim-button primary" onClick={() => settle(false)}>
          {t('userlayers.to-check-fine', 'Fine as it is')}
        </button>
        <button type="button" className="oim-button" onClick={() => settle(true)}>
          {deleted
            ? t('userlayers.to-check-delete', 'Delete it')
            : t('userlayers.to-check-put-back', 'Put the other back')}
        </button>
        {item && (
          <button
            type="button"
            className="oim-button"
            onClick={() => ws.outliner.actions.select(item, false)}
          >
            {t('userlayers.to-check-show', 'Show it')}
          </button>
        )}
      </div>
      {error && <p className="oim-ul-sharing-error">{error}</p>}
    </>
  )
}
