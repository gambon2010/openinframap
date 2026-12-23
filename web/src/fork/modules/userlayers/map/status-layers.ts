// Fork: statuses drawn on the map (model/status.ts): an outline in the state's colour
// around the feature (dashed: not confirmed), its badge from zoom 12, a dot further
// out. A pylon with something wrong: a pin on it at every zoom, above everything, and
// the lines it carries outlined, quieter, so where the damage is stands out along them.
// One source for all the layers, as only the top one's status of a feature is drawn.
// The map's own layers, so the Data layers panel's "Statuses" switches them: off, the
// map looks as if there were none.
import type { ExpressionSpecification, FilterSpecification, GeoJSONSource, Map } from 'maplibre-gl'
import type { LayerSpecificationWithZIndex } from '../../../../style/types.ts'
import type { UserLayer } from '../model/model.ts'
import {
  affectedLines,
  isTrouble,
  shownStatuses,
  type AffectedLine,
  type ShownStatus
} from '../model/status.ts'
import { STATES, STATE_COLOURS } from '../model/status.constants.ts'
import type { StatusState } from '../model/status.types.ts'
import { sortLayers } from '../ui/outliner/order.ts'
import { geometryCentre } from './geometry.ts'
import { POINT } from './render.constants.ts'
import { badgeSvg, pinSvg } from './status-badge.ts'
import { loadImage, ratio } from './symbols.ts'

/** Every status layer's id starts with this (the layer switcher's prefix). */
export const STATUS_PREFIX = 'status_'
const SOURCE = 'feature_statuses'
const BADGE_LAYER = `${STATUS_PREFIX}badge`
const DOT_LAYER = `${STATUS_PREFIX}dot`
const PIN_LAYER = `${STATUS_PREFIX}pin`
/** Clicked to open the status's card; a click on an outline opens the feature. */
export const STATUS_MARK_LAYERS = [BADGE_LAYER, DOT_LAYER, PIN_LAYER]

/** What each drawn feature is: the thing's own shape, its badge or dot, a pylon's pin,
 * a line it carries. */
type Role = 'shape' | 'mark' | 'pin' | 'line'

// Over all the map's data; My layers' own items are above.
const ZORDER = 900
// From here a badge, below a dot.
const BADGE_MINZOOM = 12
const BADGE_PX = 26
const PIN_PX = 38
// Beside what it's about, clear of a click on it.
const BESIDE: [number, number] = [20, -20]
// A pin's tip just above its pylon: a click on the pylon itself opens the pylon.
const PIN_LIFT: [number, number] = [0, -9]
const HALO_PX = 1.5
const OUTLINE_PX = 3
const RING_PX = 14
// An affected line: its own look shows between two thin sides.
// (two circuits side by side too).
const LINE_GAP_PX = 12
const LINE_SIDE_PX = 2.5
const LINE_OPACITY = 0.7
const DASHES = [2, 1.5]
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

const UNCONFIRMED: ExpressionSpecification = ['==', ['get', 'unconfirmed'], true]
const COLOUR: ExpressionSpecification = ['get', 'colour']

export function statusSource() {
  return { [SOURCE]: { type: 'geojson' as const, data: EMPTY } }
}

export function statusLayers(): LayerSpecificationWithZIndex[] {
  return [...lineLayers(), ...shapeLayers(), ...markLayers()]
}

/** Features of this role, and what else is asked. */
function only(role: Role, ...more: unknown[]): FilterSpecification {
  return ['all', ['==', ['get', 'role'], role], ...more] as FilterSpecification
}

/** The lines pylons with something wrong carry; dashed when that isn't confirmed (a
 * dash can't depend on the feature: two layers). */
function lineLayers(): LayerSpecificationWithZIndex[] {
  const line = {
    type: 'line' as const,
    source: SOURCE,
    zorder: ZORDER,
    layout: { 'line-join': 'round' as const }
  }
  const paint = {
    'line-color': COLOUR,
    'line-width': LINE_SIDE_PX,
    'line-gap-width': LINE_GAP_PX,
    'line-opacity': LINE_OPACITY
  }
  return [
    { ...line, id: `${STATUS_PREFIX}line`, filter: only('line', ['!', UNCONFIRMED]), paint },
    {
      ...line,
      id: `${STATUS_PREFIX}line_unconfirmed`,
      filter: only('line', UNCONFIRMED),
      paint: { ...paint, 'line-dasharray': DASHES }
    }
  ]
}

/** The things themselves: an area's edge over a white one, a ring around a point. */
function shapeLayers(): LayerSpecificationWithZIndex[] {
  const outline = {
    type: 'line' as const,
    source: SOURCE,
    zorder: ZORDER + 1,
    layout: { 'line-join': 'round' as const }
  }
  const paint = { 'line-color': COLOUR, 'line-width': OUTLINE_PX }
  return [
    {
      ...outline,
      id: `${STATUS_PREFIX}halo`,
      filter: only('shape'),
      paint: { 'line-color': '#fff', 'line-opacity': 0.8, 'line-width': OUTLINE_PX + 2 * HALO_PX }
    },
    {
      ...outline,
      id: `${STATUS_PREFIX}outline`,
      zorder: ZORDER + 2,
      filter: only('shape', ['!', UNCONFIRMED]),
      paint
    },
    {
      ...outline,
      id: `${STATUS_PREFIX}outline_unconfirmed`,
      zorder: ZORDER + 2,
      filter: only('shape', UNCONFIRMED),
      paint: { ...paint, 'line-dasharray': DASHES }
    },
    {
      id: `${STATUS_PREFIX}ring`,
      type: 'circle',
      source: SOURCE,
      zorder: ZORDER + 2,
      minzoom: BADGE_MINZOOM,
      filter: only('shape', POINT),
      paint: {
        'circle-radius': RING_PX,
        'circle-color': COLOUR,
        'circle-opacity': 0.25,
        'circle-stroke-color': COLOUR,
        'circle-stroke-width': OUTLINE_PX,
        'circle-stroke-opacity': ['case', UNCONFIRMED, 0.5, 1]
      }
    }
  ]
}

/** What says the state: a dot zoomed out, a badge closer; a pylon's pin always. */
function markLayers(): LayerSpecificationWithZIndex[] {
  const alwaysDrawn = { 'icon-allow-overlap': true, 'icon-ignore-placement': true }
  return [
    {
      id: DOT_LAYER,
      type: 'circle',
      source: SOURCE,
      zorder: ZORDER + 3,
      maxzoom: BADGE_MINZOOM,
      filter: only('mark'),
      paint: {
        'circle-radius': 5,
        'circle-color': COLOUR,
        'circle-opacity': ['case', UNCONFIRMED, 0.5, 1],
        'circle-stroke-color': '#fff',
        'circle-stroke-width': 1.5
      }
    },
    {
      id: BADGE_LAYER,
      type: 'symbol',
      source: SOURCE,
      zorder: ZORDER + 4,
      minzoom: BADGE_MINZOOM,
      filter: only('mark'),
      layout: { ...alwaysDrawn, 'icon-image': ['get', 'image'], 'icon-offset': BESIDE }
    },
    {
      id: PIN_LAYER,
      type: 'symbol',
      source: SOURCE,
      zorder: ZORDER + 5,
      filter: only('pin'),
      layout: {
        ...alwaysDrawn,
        'icon-image': ['get', 'image'],
        'icon-anchor': 'bottom',
        'icon-offset': PIN_LIFT,
        'icon-size': ['interpolate', ['linear'], ['zoom'], 7, 0.6, 12, 1],
        // The worst over the others.
        'symbol-sort-key': ['get', 'rank']
      }
    }
  ]
}

let drawings = 0

/** The statuses of the layers shown (`order`: the list's, top first) on the map. */
export async function drawStatuses(
  map: Map,
  layers: globalThis.Map<string, UserLayer>,
  hidden: Set<string>,
  order: string[]
) {
  const shown = shownStatuses(
    sortLayers([...layers.values()], order).filter((layer) => !hidden.has(layer.id))
  )
  const drawing = ++drawings
  if (shown.length) await addImages(map)
  // Something newer drawn while the images loaded.
  if (drawing !== drawings) return
  ;(map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData({
    type: 'FeatureCollection',
    features: [...affectedLines(shown).map(lineFeature), ...shown.flatMap(statusFeatures)]
  })
}

function drawnFeature(
  role: Role,
  geometry: GeoJSON.Geometry,
  { state, unconfirmed = false }: ShownStatus['status'],
  more: Record<string, unknown> = {}
): GeoJSON.Feature {
  return {
    type: 'Feature',
    geometry,
    properties: { role, colour: STATE_COLOURS[state], unconfirmed, ...more }
  }
}

export function lineFeature({ line, status }: AffectedLine): GeoJSON.Feature {
  return drawnFeature('line', line.geometry, status)
}

/** A status as drawn: the feature's shape, and its badge, dot or pin. */
export function statusFeatures({ item, status, disputed }: ShownStatus): GeoJSON.Feature[] {
  const role = status.lines && isTrouble(status.state) ? 'pin' : 'mark'
  const middle: GeoJSON.Point = { type: 'Point', coordinates: geometryCentre(item.geometry) }
  return [
    drawnFeature('shape', item.geometry, status),
    drawnFeature(role, middle, status, {
      fid: item.id,
      image: imageName(role, status.state, status.unconfirmed, disputed),
      rank: STATES.indexOf(status.state)
    })
  ]
}

function imageName(role: 'pin' | 'mark', state: StatusState, unconfirmed = false, disputed = false): string {
  return `status-${role}:${state}${unconfirmed ? '?' : ''}${disputed ? '≠' : ''}`
}

/** Every badge and pin as an image of the map's (once: a new style has none again). */
async function addImages(map: Map) {
  const choices = [false, true]
  for (const state of STATES)
    for (const unconfirmed of choices)
      for (const disputed of choices) {
        const marks = { unconfirmed, disputed }
        const name = (role: 'pin' | 'mark') => imageName(role, state, unconfirmed, disputed)
        await addImage(map, name('mark'), badgeSvg(state, marks, BADGE_PX * ratio))
        await addImage(map, name('pin'), pinSvg(state, marks, PIN_PX * ratio))
      }
}

async function addImage(map: Map, name: string, svg: string) {
  if (map.hasImage(name)) return
  const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`)
  if (!map.hasImage(name)) map.addImage(name, image, { pixelRatio: ratio })
}
