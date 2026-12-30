// Fork: the landmarks' map layers: each a sign with its name, height or callsign under
// it. Peaks that would overlap wait for a closer zoom, the highest drawn first; towers and
// repeaters, few, all show (a town's name hid Strasbourg's cathedral).
import type { ExpressionSpecification, SymbolLayerSpecification } from 'maplibre-gl'
import { iconByKind } from '../../core/map-style.ts'
import { font, text_paint } from '../../../style/common.ts'
import { interpolate, zoom } from '../../../style/stylehelpers.ts'
import type { LayerSpecificationWithZIndex } from '../../../style/types.ts'
import {
  HEIGHT_KINDS,
  LANDMARKS_MIN_ZOOM,
  LANDMARKS_SOURCE,
  LANDMARKS_SOURCE_LAYER,
  PEAKS_LAYER,
  REPEATERS_LAYER,
  REPEATERS_MIN_ZOOM,
  REPEATERS_SOURCE,
  REPEATERS_SOURCE_LAYER,
  REPEATER_ICON,
  REPEATER_OFF_ICON,
  TOWERS_LAYER,
  TOWER_KINDS,
  iconOf
} from './landmarks.constants.ts'

/** Where callsigns are written: below, the signs alone. */
const CALLSIGNS_FROM_ZOOM = 11

const metres: ExpressionSpecification = ['concat', ['to-string', ['round', ['get', 'metres']]], ' m']

type SymbolLayout = NonNullable<SymbolLayerSpecification['layout']>

const signLayout: SymbolLayout = {
  'icon-size': interpolate(zoom, [
    [6, 0.45],
    [14, 0.75]
  ]),
  'text-font': font,
  'text-size': 11,
  'text-offset': [0, 1],
  'text-anchor': 'top',
  // A sign whose words don't fit is still drawn.
  'text-optional': true
}

/** A landmark of these kinds, the highest first where two overlap. */
function landmarkLayer(id: string, kinds: string[], layout: SymbolLayout): LayerSpecificationWithZIndex {
  return {
    id,
    zorder: 172,
    type: 'symbol',
    source: LANDMARKS_SOURCE,
    'source-layer': LANDMARKS_SOURCE_LAYER,
    minzoom: LANDMARKS_MIN_ZOOM,
    filter: ['in', ['get', 'kind'], ['literal', kinds]],
    layout: {
      ...signLayout,
      'icon-image': iconByKind('kind', kinds, iconOf),
      'symbol-sort-key': ['-', 0, ['coalesce', ['get', 'metres'], 0]],
      ...layout
    },
    paint: text_paint
  }
}

/** "Grand Ballon", "1424 m" under it (its name alone when its altitude isn't known). */
const nameAndAltitude: ExpressionSpecification = [
  'case',
  ['has', 'metres'],
  ['concat', ['coalesce', ['get', 'name'], ''], '\n', metres],
  ['coalesce', ['get', 'name'], '']
]

export function landmarkLayers(): LayerSpecificationWithZIndex[] {
  return [
    landmarkLayer(PEAKS_LAYER, HEIGHT_KINDS, { 'text-field': nameAndAltitude }),
    landmarkLayer(TOWERS_LAYER, TOWER_KINDS, { 'text-field': metres, 'icon-allow-overlap': true }),
    {
      id: REPEATERS_LAYER,
      zorder: 173,
      type: 'symbol',
      source: REPEATERS_SOURCE,
      'source-layer': REPEATERS_SOURCE_LAYER,
      minzoom: REPEATERS_MIN_ZOOM,
      layout: {
        ...signLayout,
        'icon-allow-overlap': true,
        'icon-image': ['case', ['get', 'active'], REPEATER_ICON, REPEATER_OFF_ICON],
        'symbol-sort-key': ['case', ['get', 'active'], 0, 1],
        'text-field': ['step', ['zoom'], '', CALLSIGNS_FROM_ZOOM, ['get', 'callsigns']]
      },
      paint: text_paint
    }
  ]
}
