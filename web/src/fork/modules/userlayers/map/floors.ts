// Fork: My layers' copied buildings' floors (spec 10.122): a floor at a time per
// building, chosen on its card (kinds/building.ts), drawn from the plan copied with it
// (its own, not the map's: the copy keeps it) in the map's floor plan look
// (core/floor-plan.ts), the map under the building hidden. Hidden with its layer,
// gone with the item.
import type { ExpressionSpecification, GeoJSONSource, Map } from 'maplibre-gl'
import { floorPlanLayers } from '../../../core/floor-plan.ts'
import type { LayerSpecificationWithZIndex } from '../../../../style/types.ts'
import type { UserFeature } from '../model/model.ts'

// Not "user_": the renderer (render.ts) takes every user_ layer and source for an
// item's, and removes those it didn't make.
export const FLOORS_SOURCE = 'copied_floors'
const IDS = {
  cover: 'copied_floor_cover',
  area: 'copied_floor_area',
  areaOutline: 'copied_floor_area_outline',
  line: 'copied_floor_line',
  label: 'copied_floor_label'
}
/** The building's own outline under its floor, hiding the map (plansShown). */
const COVER = 'cover'
const IS_AREA: ExpressionSpecification = ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]]
const IS_LINE: ExpressionSpecification = [
  'in',
  ['geometry-type'],
  ['literal', ['LineString', 'MultiLineString']]
]
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

// The floor shown of each copied building (item id to level), and where they're drawn.
let shown = new globalThis.Map<string, number>()
let target:
  { map: Map; visibleItem: (id: string) => UserFeature | undefined; redrawItems: () => void } | undefined

export function floorsSource() {
  return { [FLOORS_SOURCE]: { type: 'geojson' as const, data: EMPTY } }
}

export function floorsLayers(): LayerSpecificationWithZIndex[] {
  return floorPlanLayers(FLOORS_SOURCE, IDS, {
    cover: { filter: ['==', ['get', 'kind'], COVER] },
    areas: { filter: ['all', IS_AREA, ['!=', ['get', 'kind'], COVER]] },
    lines: { filter: IS_LINE }
  })
}

/** Where the floors are drawn: the map, an item as shown now (none: hidden with its
 * layer, or deleted), and the items drawn again (a building with a floor shown loses
 * its fill: render.ts). */
export function connectFloors(
  map: Map,
  visibleItem: (id: string) => UserFeature | undefined,
  redrawItems: () => void
) {
  target = { map, visibleItem, redrawItems }
}

/** The floor of a copied building shown, if one is. */
export function shownFloor(itemId: string): number | undefined {
  return shown.get(itemId)
}

/** A copied building's floor shown (null: hidden). */
export function showFloor(itemId: string, level: number | null) {
  shown = new globalThis.Map(shown)
  if (level === null) shown.delete(itemId)
  else shown.set(itemId, level)
  drawFloors()
  target?.redrawItems()
}

/** The floors shown drawn again: after a change, those of items no longer shown left out. */
export function drawFloors() {
  if (!target) return
  const showing: { item: UserFeature; level: number }[] = []
  for (const [itemId, level] of shown) {
    const item = target.visibleItem(itemId)
    if (item?.properties.floors) showing.push({ item, level })
    else shown.delete(itemId)
  }
  ;(target.map.getSource(FLOORS_SOURCE) as GeoJSONSource | undefined)?.setData(plansShown(showing))
}

/** Each building's cover (its outline) and the pieces of its plan on the floor shown
 * (a piece spans level_low to level_high: a staircase from 0 to 3 is on each). */
export function plansShown(showing: { item: UserFeature; level: number }[]): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = []
  for (const { item, level } of showing) {
    features.push({ type: 'Feature', geometry: item.geometry, properties: { kind: COVER } })
    for (const piece of item.properties.floors?.pieces.features ?? []) {
      const low = Number(piece.properties?.level_low)
      const high = Number(piece.properties?.level_high)
      if (low <= level && level <= high) features.push(piece)
    }
  }
  return { type: 'FeatureCollection', features }
}
