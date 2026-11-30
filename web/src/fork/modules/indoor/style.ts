// Fork: the interiors' map layers (indoor.constants.ts has their look): the tint of
// what has a floor plan (buildings, and underground places dashed), then, for a floor
// chosen (floors.ts sets these layers' filters), the floor plan (core/floor-plan.ts:
// the cover hiding the map under the building, rooms, walls, paths, stairs, names).
// What stands inside isn't drawn: the building's details list it.
import type { ExpressionSpecification, FilterSpecification } from 'maplibre-gl'
import type { LayerSpecificationWithZIndex } from '../../../style/types.ts'
import { floorPlanLayers } from '../../core/floor-plan.ts'
import * as look from './indoor.constants.ts'
import { NOTHING } from './floors.ts'

const OUTLINES = 'indoor_building'
const IS_UNDERGROUND: ExpressionSpecification = ['==', ['get', 'underground'], true]

export function indoorLayers(): LayerSpecificationWithZIndex[] {
  return [
    tint(look.TINT_LAYER, ['!', IS_UNDERGROUND]),
    tint(look.PLACE_LAYER, IS_UNDERGROUND),
    outline(look.TINT_OUTLINE_LAYER, ['!', IS_UNDERGROUND], undefined),
    outline(look.PLACE_OUTLINE_LAYER, IS_UNDERGROUND, look.PLACE_DASHES),
    // A floor chosen: everything hidden until then (floors.ts sets the filters).
    ...floorPlanLayers(
      look.INDOOR_SOURCE,
      {
        cover: look.COVER_LAYER,
        area: look.AREA_LAYER,
        areaOutline: look.AREA_OUTLINE_LAYER,
        line: look.LINE_LAYER,
        label: look.LABEL_LAYER
      },
      {
        cover: { sourceLayer: OUTLINES, filter: NOTHING },
        areas: { sourceLayer: 'indoor_area', filter: NOTHING },
        lines: { sourceLayer: 'indoor_line', filter: NOTHING }
      }
    )
  ]
}

function tint(id: string, filter: FilterSpecification): LayerSpecificationWithZIndex {
  return {
    zorder: look.TINT_ZORDER,
    id,
    type: 'fill',
    source: look.INDOOR_SOURCE,
    'source-layer': OUTLINES,
    minzoom: look.INDOOR_MIN_ZOOM,
    filter,
    paint: { 'fill-color': look.TINT_COLOUR, 'fill-opacity': look.TINT_OPACITY }
  }
}

function outline(
  id: string,
  filter: FilterSpecification,
  dashes: [number, number] | undefined
): LayerSpecificationWithZIndex {
  return {
    zorder: look.TINT_ZORDER + 0.001,
    id,
    type: 'line',
    source: look.INDOOR_SOURCE,
    'source-layer': OUTLINES,
    minzoom: look.INDOOR_MIN_ZOOM,
    filter,
    paint: {
      'line-color': look.TINT_COLOUR,
      'line-width': look.TINT_OUTLINE_WIDTH,
      ...(dashes ? { 'line-dasharray': dashes } : {})
    }
  }
}
