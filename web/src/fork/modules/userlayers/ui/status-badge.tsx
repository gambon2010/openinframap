// Fork: a status's badge (map/status-badge.ts) in the page: the list, the buttons, the
// key.
import { SvgMarkup } from '../../../ui/react/svg-markup.tsx'
import { type BadgeMarks, badgeSvg } from '../map/status-badge.ts'
import type { StatusState } from '../model/status.types.ts'

const SIZE = 16

interface StatusBadgeProps {
  state: StatusState
  marks?: BadgeMarks
  size?: number
}

export function StatusBadge({ state, marks, size = SIZE }: StatusBadgeProps) {
  return <SvgMarkup svg={badgeSvg(state, marks, size)} className="oim-status-badge" />
}
