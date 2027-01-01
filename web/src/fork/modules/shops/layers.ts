// Fork: the shops' and services' map layer: each a sign of its trade in its family's
// colour. The best known first; signs that would overlap wait for a closer zoom, where
// all show.
import type { ExpressionSpecification } from 'maplibre-gl'
import { font, text_paint } from '../../../style/common.ts'
import { interpolate, zoom } from '../../../style/stylehelpers.ts'
import type { LayerSpecificationWithZIndex } from '../../../style/types.ts'
import {
  FAMILIES,
  type Family,
  SHOPS_LAYER,
  SHOPS_MIN_ZOOM,
  SHOPS_SOURCE,
  SHOPS_SOURCE_LAYER,
  TRADE_SIGNS,
  signOf
} from './shops.constants.ts'

const ALL_FROM_ZOOM = 18
const NAMES_FROM_ZOOM = 17
/** Under the critical sites' signs: those are what the map is for. */
const ZORDER = 165

/** What a place is -> its sign, each named in full (the key hides by them). */
function signExpression(): ExpressionSpecification {
  const byFamily = FAMILIES.flatMap((family) => [family, tradeExpression(family)])
  return ['match', ['get', 'family'], ...byFamily, signOf('shop')] as unknown as ExpressionSpecification
}

function tradeExpression(family: Family): unknown[] {
  const byTrade = Object.entries(TRADE_SIGNS[family]).flatMap(([trade, whats]) => [
    whats,
    `${signOf(family)}_${trade}`
  ])
  return ['match', ['get', 'what'], ...byTrade, signOf(family)]
}

export function shopLayers(): LayerSpecificationWithZIndex[] {
  return [
    {
      id: SHOPS_LAYER,
      zorder: ZORDER,
      type: 'symbol',
      source: SHOPS_SOURCE,
      'source-layer': SHOPS_SOURCE_LAYER,
      minzoom: SHOPS_MIN_ZOOM,
      // The last tiles hold all of them from 17: the lesser known wait.
      filter: ['any', ['get', 'known'], ['>=', ['zoom'], ALL_FROM_ZOOM]],
      layout: {
        'icon-image': signExpression(),
        'icon-size': interpolate(zoom, [
          [16, 0.55],
          [18, 0.75]
        ]),
        'icon-overlap': ['step', ['zoom'], 'never', ALL_FROM_ZOOM, 'always'],
        'symbol-sort-key': ['case', ['get', 'known'], 0, 1],
        'text-field': ['step', ['zoom'], '', NAMES_FROM_ZOOM, ['get', 'name']],
        'text-font': font,
        'text-size': 11,
        'text-offset': [0, 1.1],
        'text-anchor': 'top',
        'text-optional': true
      },
      paint: text_paint
    }
  ]
}
