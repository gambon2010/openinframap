// Fork: My layers' map tools (tools.ts): with the copy and the status tools, Shift + drag
// draws a box, and everything of the map in it is taken at once: copied (copy.ts), or
// picked for a status (pick-things.ts).
import type { MapMouseEvent } from 'maplibre-gl'
import { Changes } from '../../../../core/changes.ts'
import type { Tool, ToolsContext } from '../tools.types.ts'
import { copyAllIn } from './copy.ts'
import { pickAllIn } from './pick-things.ts'

type Corner = [x: number, y: number]
/** A box on the map's pixels: its top left corner, its bottom right one. */
export type ScreenBox = [Corner, Corner]

/** What the box is for, by tool; the others have none. */
const TAKES: { [mode in Tool['mode']]?: (c: ToolsContext, box: ScreenBox) => Promise<void> } = {
  copy: copyAllIn,
  status: pickAllIn
}

// Moved less than this, it's a click (as MapLibre's own clickTolerance), in pixels.
const CLICK_SLACK = 3

/** The box being drawn, from where it started to the pointer (none: null); its outline:
 * ui/drag-box-outline.tsx. */
export class DragBox extends Changes {
  corners: [Corner, Corner] | null = null

  draw(corners: [Corner, Corner] | null) {
    this.corners = corners
    this.notify()
  }
}

/** Shift pressed down with a tool that has a box: it starts there. */
export function startDragBox(c: ToolsContext, e: MapMouseEvent) {
  if (!TAKES[c.tool.mode] || !e.originalEvent.shiftKey) return
  e.preventDefault()
  c.map.dragPan.disable()
  const start: Corner = [e.point.x, e.point.y]
  c.dragBox.draw([start, start])
}

/** The box follows the pointer. */
export function moveDragBox(c: ToolsContext, e: MapMouseEvent) {
  const { corners } = c.dragBox
  if (corners) c.dragBox.draw([corners[0], [e.point.x, e.point.y]])
}

/** Released: the tool takes what's in the box. Not dragged: a Shift + click, the tool's
 * click takes it. */
export async function endDragBox(c: ToolsContext, e: MapMouseEvent) {
  const { corners } = c.dragBox
  if (!corners) return
  c.dragBox.draw(null)
  c.map.dragPan.enable()
  const [x0, y0] = corners[0]
  const { x, y } = e.point
  if (Math.hypot(x - x0, y - y0) < CLICK_SLACK) return
  await TAKES[c.tool.mode]?.(c, [
    [Math.min(x0, x), Math.min(y0, y)],
    [Math.max(x0, x), Math.max(y0, y)]
  ])
}
