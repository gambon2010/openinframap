// Fork: building numbers, a layer to switch on (Data layers → Background map →
// Building numbers): each building's number within its neighbourhood, or its commune
// when it has none ("STR-NEU-12", "WIS-47"), the same for everyone sharing the map.
// Made with the background map (tools/basemap, BuildingNumbers.java), drawn from its
// zoom 15 tiles' `building_numbers` layer. Written whole or as the number alone
// (Settings: more fit). The same layer marks the slivers (a staircase's steps drawn
// as buildings): left out of the buildings outside 3D.
import type { ExpressionSpecification, FilterSpecification, Map } from 'maplibre-gl'
import { el } from 'redom'
import { LayerSpecificationWithZIndex } from '../../../style/types.ts'
import { font, text_paint } from '../../../style/common.ts'
import { BUILDINGS_LAYER, BUILDINGS_SOURCE } from '../../core/buildings.ts'
import { t } from '../../core/i18n.ts'
import { readText, writeText } from '../../core/storage.ts'
import { addSettingsSection } from '../../ui/settings.ts'
import {
  NUMBERS_FROM_ZOOM,
  NUMBERS_LABELS_KEY,
  NUMBERS_LAYER,
  NUMBERS_SOURCE_LAYER,
  NUMBERS_ZORDER
} from './buildings.constants.ts'

/** The buildings' layers drawn outside 3D (their outline, click area and shadow): the
 * slivers are left out of these. */
const FLAT_LAYERS = [BUILDINGS_LAYER, `${BUILDINGS_LAYER}_hit`, `${BUILDINGS_LAYER}_shadow`]

type LabelStyle = 'full' | 'number'

export function numbersLayers(): LayerSpecificationWithZIndex[] {
  return [
    {
      id: NUMBERS_LAYER,
      type: 'symbol',
      source: BUILDINGS_SOURCE,
      'source-layer': NUMBERS_SOURCE_LAYER,
      filter: ['has', 'number'],
      minzoom: NUMBERS_FROM_ZOOM,
      zorder: NUMBERS_ZORDER,
      layout: {
        'text-field': labelOf(labelStyle()),
        'text-font': font,
        'text-size': 11,
        // Where two would overlap (small buildings side by side), one waits for a
        // closer zoom rather than both being unreadable.
        'text-padding': 1,
        visibility: 'none'
      },
      paint: text_paint
    }
  ]
}

/** Leaves the slivers of the tiles loaded out of the flat buildings, as tiles come
 * (kept from view to view, so a sliver doesn't flash back while moving). */
export function followSlivers(map: Map) {
  addLabelSetting(map)
  const original = new globalThis.Map<string, FilterSpecification | undefined>()
  const hidden = new Set<number>()
  const refresh = () => {
    if (!shown(map, BUILDINGS_LAYER)) return
    const before = hidden.size
    for (const id of sliversLoaded(map)) hidden.add(id)
    if (hidden.size > before) leaveOut(map, hidden, original)
  }
  map.on('moveend', refresh)
  // Switched on: the view's at once.
  map.on('styledata', refresh)
}

/** The slivers' building ids in the background map's tiles loaded. */
function sliversLoaded(map: Map): number[] {
  if (!map.getSource(BUILDINGS_SOURCE)) return []
  const found = map.querySourceFeatures(BUILDINGS_SOURCE, {
    sourceLayer: NUMBERS_SOURCE_LAYER,
    filter: ['has', 'sliver']
  })
  return found.map((f) => f.id).filter((id): id is number => typeof id === 'number')
}

function shown(map: Map, layer: string): boolean {
  return Boolean(map.getLayer(layer)) && map.getLayoutProperty(layer, 'visibility') === 'visible'
}

/** The slivers left out of the flat buildings' layers (their own filters kept). */
function leaveOut(
  map: Map,
  hidden: Set<number>,
  original: globalThis.Map<string, FilterSpecification | undefined>
) {
  const notSliver: FilterSpecification = ['!', ['in', ['id'], ['literal', [...hidden]]]]
  for (const id of FLAT_LAYERS) {
    if (!map.getLayer(id)) continue
    if (!original.has(id)) original.set(id, map.getFilter(id) as FilterSpecification | undefined)
    const own = original.get(id)
    const kept = own ? (['all', own, notSliver] as FilterSpecification) : notSliver
    map.setFilter(id, kept)
  }
}

/** The label: "STR-NEU-12", or "12" (more of them fit). */
function labelOf(style: LabelStyle): ExpressionSpecification {
  const number: ExpressionSpecification = ['to-string', ['get', 'number']]
  return style === 'number' ? number : ['concat', ['get', 'prefix'], '-', number]
}

function labelStyle(): LabelStyle {
  return readText(NUMBERS_LABELS_KEY) === 'number' ? 'number' : 'full'
}

/** Settings → Building numbers: written whole or as the number alone (this browser). */
function addLabelSetting(map: Map) {
  const choice = el(
    'select',
    el('option', t('buildings.numbers-full', 'With their place (STR-NEU-12)'), { value: 'full' }),
    el('option', t('buildings.numbers-short', 'The number only (12)'), { value: 'number' })
  ) as HTMLSelectElement
  choice.value = labelStyle()
  choice.onchange = () => {
    writeText(NUMBERS_LABELS_KEY, choice.value)
    if (map.getLayer(NUMBERS_LAYER)) map.setLayoutProperty(NUMBERS_LAYER, 'text-field', labelOf(labelStyle()))
  }
  addSettingsSection({
    el: el(
      'section',
      el('h3', t('buildings.numbers-title', 'Building numbers')),
      el('label', t('buildings.numbers-labels', 'Written'), ' ', choice)
    ),
    refresh: () => (choice.value = labelStyle())
  })
}
