// Fork: the copy and status tools' box on the map while it's drawn (map/tools/drag-box.ts).
import { useChanges } from '../../../ui/react/use-changes.ts'
import type { DragBox } from '../map/tools/drag-box.ts'

export function DragBoxOutline({ box }: { box: DragBox }) {
  useChanges(box)
  if (!box.corners) return null
  const [[x0, y0], [x1, y1]] = box.corners
  const place = {
    left: Math.min(x0, x1),
    top: Math.min(y0, y1),
    width: Math.abs(x1 - x0),
    height: Math.abs(y1 - y0)
  }
  return <div className="oim-ul-drag-box" style={place} />
}
