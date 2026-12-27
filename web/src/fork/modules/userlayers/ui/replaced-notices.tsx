// Fork: "Alex also changed 2nd Company": someone replaced what you had just changed
// (state/replaced.ts), said at the bottom of the map for a while, with a way to put yours
// back.
import { useEffect } from 'react'
import { t } from '../../../core/i18n.ts'
import { kindOf } from '../kinds/index.ts'
import type { UserFeature } from '../model/model.ts'
import type { Notice } from '../state/replaced.ts'
import { fieldLabel } from './conflicts.tsx'
import type { Workspace } from './workspace.tsx'

const SHOWN_MS = 15_000

export function ReplacedNotices({ ws }: { ws: Workspace }) {
  const { notices } = ws.store.replaced
  if (!notices.length) return null
  return (
    <div className="oim-ul-replaced" role="status">
      {notices.map((notice) => (
        <Line key={notice.mine.feature.id} ws={ws} notice={notice} />
      ))}
    </div>
  )
}

function Line({ ws, notice }: { ws: Workspace; notice: Notice }) {
  const { store } = ws
  useEffect(() => {
    const timer = setTimeout(() => dismiss(ws, notice), SHOWN_MS)
    return () => clearTimeout(timer)
  }, [ws, notice])
  const isPlaced = store.layers.has(notice.mine.layerId)
  return (
    <div className="oim-ul-replaced-line">
      <span>{said(notice)}</span>
      {isPlaced && (
        <button
          type="button"
          onClick={() => {
            store.putBack(notice)
            dismiss(ws, notice)
          }}
        >
          {notice.fields.length
            ? t('userlayers.replaced.mine', 'Put mine back')
            : t('userlayers.replaced.item', 'Put it back')}
        </button>
      )}
      <button
        type="button"
        aria-label={t('userlayers.replaced.close', 'Close')}
        onClick={() => dismiss(ws, notice)}
      >
        ×
      </button>
    </div>
  )
}

function dismiss(ws: Workspace, notice: Notice) {
  const { replaced } = ws.store
  replaced.notices = replaced.notices.filter((each) => each !== notice)
  ws.update()
}

function said({ mine, fields, by }: Notice): string {
  const name = by ?? t('userlayers.replaced.someone', 'Someone')
  const item = nameOf(mine.feature)
  if (!fields.length) return t('userlayers.replaced.deleted', '{{name}} deleted {{item}}', { name, item })
  const what = fields.map(fieldLabel).join(', ').toLowerCase()
  return t('userlayers.replaced.changed', '{{name}} also changed {{item}} ({{what}})', { name, item, what })
}

/** What it's called, else what it is. */
function nameOf(feature: UserFeature): string {
  const { name, modifiers } = feature.properties
  return modifiers?.T || name || kindOf(feature.properties).what(feature)
}
