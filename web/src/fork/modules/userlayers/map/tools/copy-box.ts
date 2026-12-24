// Fork: My layers' map tools (tools.ts): with the copy tool, Shift + drag draws a box
// and everything of the map in it is copied into the active layer at once (copy.ts:
// each once), a whole street's buildings in one go. MapLibre's own Shift + drag zoom
// is off meanwhile (the copy tool's map mode).
import type { MapMouseEvent } from 'maplibre-gl'
import { Changes } from '../../../../core/changes.ts'
import { t } from '../../../../core/i18n.ts'
import type { ToolsContext } from '../tools.types.ts'
import { copyFeature, mapFeaturesIn } from './copy.ts'

type Corner = [x: number, y: number]

/** The box being drawn, on the map's pixels (none: null); its outline:
 * ui/copy-box-outline.tsx. */
export class CopyBox extends Changes {
  corners: [Corner, Corner] | null = null

  draw(corners: [Corner, Corner] | null) {
    this.corners = corners
    this.notify()
  }
}

/** Shift pressed down with the copy tool: the box starts there. */
export function startCopyBox(c: ToolsContext, e: MapMouseEvent) {
  if (c.tool.mode !== 'copy' || !e.originalEvent.shiftKey) return
  e.preventDefault()
  c.map.dragPan.disable()
  const start: Corner = [e.point.x, e.point.y]
  c.copyBox.draw([start, start])
}

/** The box follows the pointer. */
export function dragCopyBox(c: ToolsContext, e: MapMouseEvent) {
  const { corners } = c.copyBox
  if (corners) c.copyBox.draw([corners[0], [e.point.x, e.point.y]])
}

/** Released: what's in the box is copied, each once; the message says how many. */
export async function endCopyBox(c: ToolsContext, e: MapMouseEvent) {
  const { corners } = c.copyBox
  if (!corners) return
  c.copyBox.draw(null)
  c.map.dragPan.enable()
  const [x0, y0] = corners[0]
  const features = mapFeaturesIn(c, [
    [Math.min(x0, e.point.x), Math.min(y0, e.point.y)],
    [Math.max(x0, e.point.x), Math.max(y0, e.point.y)]
  ])
  let copied = 0
  // One after the other: each checks what's already in the layer (a building cut into
  // pieces by its tiles comes once).
  for (const feature of features) if ((await copyFeature(c, feature)) === 'copied') copied++
  c.message = t(
    'userlayers.copy.box-done',
    'Copied {{count}} (any already in the layer left as they were).',
    {
      count: copied
    }
  )
  c.notify()
}
