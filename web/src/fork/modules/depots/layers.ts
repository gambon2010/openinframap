// Fork: the depots' map layer: each a sign of what it's used for, where the ICPE register
// places it (over that layer's dot when both are on). The tiles hold the largest first
// (oim_depot_zoom); signs that would overlap give way to the largest.
import { iconByKind } from '../../core/map-style.ts'
import { font, text_paint } from '../../../style/common.ts'
import { interpolate, zoom } from '../../../style/stylehelpers.ts'
import type { LayerSpecificationWithZIndex } from '../../../style/types.ts'
import {
  DEPOTS_LAYER,
  DEPOTS_MIN_ZOOM,
  DEPOTS_SOURCE,
  DEPOTS_SOURCE_LAYER,
  USES,
  iconOf
} from './depots.constants.ts'

/** From where every sign shows, overlapping or not, and from where names are written. */
const ALL_FROM_ZOOM = 11
const NAMES_FROM_ZOOM = 12

export function depotLayers(): LayerSpecificationWithZIndex[] {
  return [
    {
      id: DEPOTS_LAYER,
      zorder: 171,
      type: 'symbol',
      source: DEPOTS_SOURCE,
      'source-layer': DEPOTS_SOURCE_LAYER,
      minzoom: DEPOTS_MIN_ZOOM,
      layout: {
        'icon-image': iconByKind('use', USES, iconOf),
        'icon-size': interpolate(zoom, [
          [6, 0.4],
          [10, 0.6],
          [14, 0.8]
        ]),
        'icon-overlap': ['step', ['zoom'], 'never', ALL_FROM_ZOOM, 'always'],
        'symbol-sort-key': ['-', 0, ['coalesce', ['get', 'volume'], 0]],
        // Who is there says more than the landlord's name.
        'text-field': [
          'step',
          ['zoom'],
          '',
          NAMES_FROM_ZOOM,
          ['coalesce', ['get', 'tenants'], ['get', 'name']]
        ],
        'text-font': font,
        'text-size': 11,
        'text-offset': [0, 1.2],
        'text-anchor': 'top',
        'text-optional': true
      },
      paint: text_paint
    }
  ]
}
