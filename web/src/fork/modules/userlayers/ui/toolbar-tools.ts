// Fork: My layers' tools (the toolbar, toolbar.tsx): their keys and groups, what each
// starts on the map (the tool and the hint shown), and the drawing a picked graphic
// needs (its points: a fixed number, a range, or an arrow's path).
import { t } from '../../../core/i18n.ts'
import { isAxis, pointCount } from '../graphics/graphics.ts'
import type { Tool } from '../map/tools.types.ts'
import type { FeatureProps } from '../model/model.ts'
import { measurePrefs } from '../../../services/measure-prefs.ts'
import { radioSettingsOf } from '../radio/settings.ts'
import { DEFAULT_SIGHT } from '../measure/sight.ts'

/** The map toolbar's tools: [id, label, key]; their icons: tool-icons.tsx. */
export const TOOLS: [string, string, string][] = [
  ['select', 'Select and move', 'V'],
  ['symbol', 'Symbol', 'S'],
  ['graphic', 'Arrow or graphic', 'A'],
  ['line', 'Line', 'L'],
  ['area', 'Area', 'R'],
  ['marker', 'Marker', 'M'],
  ['image', 'Picture', 'P'],
  ['copy', 'Copy from the map', 'C'],
  ['status', 'Set statuses', 'T'],
  // Measuring (kinds/measure.tsx): a measurement is an item like the others.
  ['measure-distance', 'Measure a distance', 'D'],
  ['measure-area', 'Measure an area', 'E'],
  ['measure-rings', 'Range rings', 'O'],
  ['measure-sight', 'Line of sight', 'I'],
  ['radio', 'Radio range', 'W']
]

/** The toolbar's buttons: a tool, or a group of tools sharing one button (its ▾
 * lists them). */
export interface ToolGroup {
  id: string
  label: string
  tools: string[]
}

export const TOOL_GROUPS: ToolGroup[] = [
  { id: 'select', label: 'Select', tools: ['select'] },
  { id: 'symbol', label: 'Symbols', tools: ['symbol'] },
  { id: 'graphic', label: 'Graphics', tools: ['graphic'] },
  { id: 'draw', label: 'Draw: line, area, marker, picture', tools: ['line', 'area', 'marker', 'image'] },
  { id: 'copy', label: 'Copy from the map', tools: ['copy'] },
  { id: 'status', label: 'Set statuses', tools: ['status'] },
  {
    id: 'measure',
    label: 'Measure: distance, area, range rings, line of sight, radio range',
    tools: ['measure-distance', 'measure-area', 'measure-rings', 'measure-sight', 'radio']
  }
]

/** A tool started on the map, and the hint shown while it's on. */
export interface ToolStart {
  tool: Tool
  hint: string
}

/** What the tools that start straight away do (the others open the symbol picker or
 * a file): made when chosen (the hints in the language of the moment, the range
 * rings' distances as last set). */
export const TOOL_STARTS: { [id: string]: () => ToolStart } = {
  line: () => drawing('line'),
  area: () => drawing('area'),
  'measure-distance': () => measuring('distance'),
  'measure-area': () => measuring('area'),
  'measure-sight': () => ({
    tool: {
      mode: 'line',
      points: [],
      max: 2,
      properties: { kind: 'measure', measure: 'sight', ...DEFAULT_SIGHT }
    },
    hint: t(
      'userlayers.sight-hint',
      'Click where you stand, then what you want to see. Right-click: start again.'
    )
  }),
  'measure-rings': () => ({
    tool: { mode: 'place', properties: { kind: 'measure', measure: 'rings', radii: measurePrefs.radii } },
    hint: t(
      'userlayers.rings-hint',
      'Click the centre of the rings (their distances: on its card); Shift + click: several. Right-click: stop.'
    )
  }),
  radio: () => ({
    tool: { mode: 'place', properties: { kind: 'radio', radio: radioSettingsOf(undefined) } },
    hint: t(
      'userlayers.radio.hint',
      'Click where the radio is: the ground it reaches is coloured (its kind and its antenna: on its card). Shift + click: several. Right-click: stop.'
    )
  }),
  marker: () => ({
    tool: { mode: 'place', properties: { kind: 'marker' } },
    hint: t(
      'userlayers.marker-hint',
      'Click the map to put a marker there; Shift + click: several. Shift + scroll: its size; right-click: stop.'
    )
  }),
  status: () => ({
    tool: { mode: 'status' },
    hint: t(
      'userlayers.status.hint',
      'Click pylons, substations, sites, buildings... (again: take one out), or Shift + drag a box; then choose their status. Esc to stop.'
    )
  }),
  copy: () => ({
    tool: { mode: 'copy' },
    hint: t(
      'userlayers.copy-hint',
      'Click lines, substations, sites, buildings... to copy them into the layer; Shift + drag a box to copy everything in it. Esc to stop.'
    )
  })
}

function drawing(mode: 'line' | 'area'): ToolStart {
  return {
    tool: { mode, points: [] },
    hint: t(
      'userlayers.draw-hint',
      'Click to add points; double-click or Enter to finish. Backspace: take back a point; right-click: start again.'
    )
  }
}

function measuring(measure: 'distance' | 'area'): ToolStart {
  return {
    tool: {
      mode: measure === 'area' ? 'area' : 'line',
      points: [],
      properties: { kind: 'measure', measure }
    },
    hint: t(
      'userlayers.measure-hint',
      'Click points; double-click or Enter to finish. Backspace: take back a point; right-click: start again.'
    )
  }
}

/** A symbol picked: placed by clicking. */
export function symbolStart(sidc: string, name: string): ToolStart {
  return {
    tool: { mode: 'place', properties: { kind: 'symbol', sidc } },
    hint: t(
      'userlayers.place-hint',
      'Click the map to put "{{name}}" there; Shift + click: several. Shift + scroll: its size; right-click: stop.',
      { name }
    )
  }
}

/** A tactical graphic picked: drawn by its points (an arrow along its path), or null
 * when the library can't draw it. lib: the graphics library (graphicsLibrary()). */
export function graphicStart(
  lib: Parameters<typeof pointCount>[0],
  sidc: string,
  name: string
): ToolStart | null {
  const count = pointCount(lib, sidc)
  if (!count) return null
  const properties: FeatureProps = { kind: 'graphic', sidc }
  if (isAxis(lib, sidc)) {
    // Arrows: the path from tail to tip; the width has its own handle.
    return {
      tool: { mode: 'graphic', properties, points: [], min: 2, max: Infinity, axis: true },
      hint: t(
        'userlayers.axis-hint',
        '"{{name}}": click where the arrow starts, then along its path, and double-click (or Enter) where it points to. Backspace: take back a point; right-click: start again; Shift + scroll: its width (or drag the handle at the arrowhead’s corner afterwards).',
        { name }
      )
    }
  }
  const max = Number.isFinite(count.max) && count.max < 1000 ? count.max : Infinity
  const hint =
    count.min === max
      ? t(
          'userlayers.graphic-hint-fixed',
          '"{{name}}": click {{n}} points on the map. Backspace: take back a point.',
          {
            name,
            n: count.min
          }
        )
      : t(
          'userlayers.graphic-hint',
          '"{{name}}": click at least {{n}} points; double-click or Enter to finish. Backspace: take back a point; right-click: start again.',
          { name, n: count.min }
        )
  return { tool: { mode: 'graphic', properties, points: [], min: count.min, max }, hint }
}

/** A picture uploaded (its id): placed by clicking. */
export function imageStart(image: string): ToolStart {
  return {
    tool: { mode: 'place', properties: { kind: 'image', image, name: '' } },
    hint: t(
      'userlayers.image-hint',
      'Click the map to put the picture there; Shift + click: several. Shift + scroll: its size; right-click: stop.'
    )
  }
}
