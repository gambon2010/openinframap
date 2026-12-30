// Fork: a note's sign (map/note-badge.ts) in the page: the list, the key.
import { SvgMarkup } from '../../../ui/react/svg-markup.tsx'
import { noteSvg } from '../map/note-badge.ts'

const SIZE = 16

export function NoteBadge({ size = SIZE }: { size?: number }) {
  return <SvgMarkup svg={noteSvg(size)} className="oim-status-badge" />
}
