// Fork: the copy tool's box on the map while it's drawn (map/tools/copy-box.ts).
import { useChanges } from '../../../ui/react/use-changes.ts'
import type { CopyBox } from '../map/tools/copy-box.ts'

export function CopyBoxOutline({ box }: { box: CopyBox }) {
  useChanges(box)
  if (!box.corners) return null
  const [[x0, y0], [x1, y1]] = box.corners
  const place = {
    left: Math.min(x0, x1),
    top: Math.min(y0, y1),
    width: Math.abs(x1 - x0),
    height: Math.abs(y1 - y0)
  }
  return <div className="oim-ul-copy-box" style={place} />
}
