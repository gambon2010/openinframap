// Fork: the hint at the bottom of the map while a tool is in use ("Click the map
// to put a marker there"), with a Stop button.
import { t } from '../../../core/i18n.ts'
import type { Tools } from '../map/tools.ts'

export function Toast({ tools }: { tools: Tools }) {
  const { tool, message } = tools
  if (tool.mode === 'select' || !message) return null
  const points = tool.mode === 'graphic' ? tool.points.length : 0
  const soFar = points ? ' ' + t('userlayers.points-so-far', '({{n}} so far)', { n: points }) : ''
  return (
    <div className="oim-ul-toast" role="status">
      <span>{message + soFar}</span>
      <button type="button" onClick={() => tools.setTool({ mode: 'select' })}>
        {t('userlayers.stop', 'Stop (Esc)')}
      </button>
    </div>
  )
}
