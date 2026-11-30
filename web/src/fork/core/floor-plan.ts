// Fork: a floor plan's map layers, one look wherever it's drawn (docs/STYLE.md): a cover
// hiding the map under the building, its rooms, open areas and columns, their outlines,
// walls, paths and stairs, and room names. Drawn by the map's interiors
// (modules/indoor: Tegola's tiles, a floor chosen by filter) and by My layers' copied
// buildings (modules/userlayers: their own pieces).
import type { FilterSpecification } from 'maplibre-gl'
import type { LayerSpecificationWithZIndex } from '../../style/types.ts'
import { font, text_paint } from '../../style/common.ts'
import * as look from './floor-plan.constants.ts'
import { t } from './i18n.ts'

/** Where a part of the plan comes from: a tile layer of the source (none for a
 * GeoJSON source), and which of its features. */
export interface PlanPart {
  sourceLayer?: string
  filter: FilterSpecification
}

/** The layers' ids. */
export interface PlanIds {
  cover: string
  area: string
  areaOutline: string
  line: string
  label: string
}

/** The plan's layers from `source`, each part where `parts` says. */
export function floorPlanLayers(
  source: string,
  ids: PlanIds,
  parts: { cover: PlanPart; areas: PlanPart; lines: PlanPart }
): LayerSpecificationWithZIndex[] {
  const from = (part: PlanPart) => ({
    source,
    ...(part.sourceLayer ? { 'source-layer': part.sourceLayer } : {}),
    filter: part.filter
  })
  return [
    {
      zorder: look.FLOOR_ZORDER - 0.001,
      id: ids.cover,
      type: 'fill',
      ...from(parts.cover),
      paint: { 'fill-color': look.COVER_COLOUR, 'fill-opacity': 1 }
    },
    {
      zorder: look.FLOOR_ZORDER,
      id: ids.area,
      type: 'fill',
      ...from(parts.areas),
      paint: {
        // Rooms filled, corridors and open areas lighter, columns dark.
        'fill-color': [
          'match',
          ['get', 'kind'],
          'room',
          look.ROOM_COLOUR,
          'column',
          look.WALL_COLOUR,
          look.OPEN_COLOUR
        ],
        'fill-opacity': 1
      }
    },
    {
      // Each space's outline: its walls where none are drawn.
      zorder: look.FLOOR_ZORDER + 0.001,
      id: ids.areaOutline,
      type: 'line',
      ...from(parts.areas),
      paint: { 'line-color': look.WALL_COLOUR, 'line-width': 1 }
    },
    {
      // Walls, paths, stairs and escalators; walls thicker.
      zorder: look.FLOOR_ZORDER + 0.002,
      id: ids.line,
      type: 'line',
      ...from(parts.lines),
      paint: { 'line-color': look.WALL_COLOUR, 'line-width': ['match', ['get', 'kind'], 'wall', 2, 1] }
    },
    {
      // Names, or references ("204"), of rooms and spaces.
      zorder: look.FLOOR_ZORDER + 0.004,
      id: ids.label,
      type: 'symbol',
      ...from(parts.areas),
      layout: {
        'text-field': ['coalesce', ['get', 'name'], ['get', 'ref'], ''],
        'text-font': font,
        'text-size': 11,
        'text-optional': true
      },
      paint: text_paint
    }
  ]
}

/** A floor as people say it: "Ground floor", "Floor 2", "Basement 1" (French and
 * OSM count the ground floor as 0). */
export function floorName(level: number, names: { ground: string; floor: string; basement: string }): string {
  if (level === 0) return names.ground
  if (level < 0) return names.basement.replace('{{n}}', String(-level))
  return names.floor.replace('{{n}}', String(level))
}

/** A floor in the reader's language: "Ground floor", "Floor 2", "Basement 1". */
export function floorLabel(level: number): string {
  return floorName(level, {
    ground: t('indoor.ground-floor', 'Ground floor'),
    floor: t('indoor.floor-n', 'Floor {{n}}'),
    basement: t('indoor.basement-n', 'Basement {{n}}')
  })
}
