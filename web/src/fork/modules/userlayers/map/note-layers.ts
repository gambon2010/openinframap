// Fork: notes drawn on the map (model/notes.ts): a sheet of paper beside the feature from
// zoom 12, a small dot further out. One source for all the layers, as only the top one's
// note of a feature is drawn. The map's own layers, so the Data layers panel's "Notes"
// switches them.
import type { GeoJSONSource, Map } from 'maplibre-gl'
import type { LayerSpecificationWithZIndex } from '../../../../style/types.ts'
import type { UserFeature, UserLayer } from '../model/model.ts'
import { shownNotes } from '../model/notes.ts'
import { sortLayers } from '../ui/outliner/order.ts'
import { markPosition } from './geometry.ts'
import { noteSvg } from './note-badge.ts'
import { addSvgImage, ratio } from './symbols.ts'

/** Every note layer's id starts with this (the layer switcher's prefix). */
export const NOTES_PREFIX = 'notes_'
const SOURCE = 'feature_notes'
const BADGE_LAYER = `${NOTES_PREFIX}badge`
const DOT_LAYER = `${NOTES_PREFIX}dot`
/** Clicked to open the note's card. */
export const NOTE_MARK_LAYERS = [BADGE_LAYER, DOT_LAYER]

// With the statuses' badges (status-layers.ts), over all the map's data.
const ZORDER = 903
const BADGE_MINZOOM = 12
const BADGE_PX = 26
// Beside what it's about, on the other side than its status.
const BESIDE: [number, number] = [-20, -20]
const IMAGE = 'note-badge'
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

export function noteSource() {
  return { [SOURCE]: { type: 'geojson' as const, data: EMPTY } }
}

export function noteLayers(): LayerSpecificationWithZIndex[] {
  return [
    {
      id: DOT_LAYER,
      type: 'circle',
      source: SOURCE,
      zorder: ZORDER,
      maxzoom: BADGE_MINZOOM,
      paint: {
        'circle-radius': 4,
        'circle-color': '#ffd94a',
        'circle-stroke-color': '#5a4a00',
        'circle-stroke-width': 1.2
      }
    },
    {
      id: BADGE_LAYER,
      type: 'symbol',
      source: SOURCE,
      zorder: ZORDER + 1,
      minzoom: BADGE_MINZOOM,
      layout: {
        'icon-image': IMAGE,
        'icon-offset': BESIDE,
        'icon-allow-overlap': true,
        'icon-ignore-placement': true
      }
    }
  ]
}

let drawings = 0

/** The notes of the layers shown (`order`: the list's, top first) on the map. */
export async function drawNotes(
  map: Map,
  layers: globalThis.Map<string, UserLayer>,
  hidden: Set<string>,
  order: string[]
) {
  const shown = shownNotes(sortLayers([...layers.values()], order).filter((layer) => !hidden.has(layer.id)))
  const drawing = ++drawings
  if (shown.length) await addSvgImage(map, IMAGE, noteSvg(BADGE_PX * ratio))
  // Something newer drawn while the image loaded.
  if (drawing !== drawings) return
  ;(map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData({
    type: 'FeatureCollection',
    features: shown.map(noteMark)
  })
}

/** A note as drawn: a mark at the middle of what it's about. */
export function noteMark(item: UserFeature): GeoJSON.Feature {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: markPosition(item.geometry) },
    properties: { fid: item.id }
  }
}
