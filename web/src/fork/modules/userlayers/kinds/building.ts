// Fork: a building copied from the map (the copy tool, map/tools/copy.ts): its exact
// outline, drawn as an area in its colour, its name written in it. Its shape is the
// building's: it can't be dragged or reshaped (no handles), only named, coloured,
// noted, moved to another layer or deleted. Copied with its floor plan: its card offers
// its floors (a chip each: one shown at a time, clicked again to hide it).
import { el } from 'redom'
import { toolIcon } from '../ui/tool-icons.ts'
import { t } from '../../../core/i18n.ts'
import { floorLabel } from '../../../core/floor-plan.ts'
import { toggleChip } from '../../../ui/chip.ts'
import { showFloor, shownFloor } from '../map/floors.ts'
import type { UserFeature } from '../model/model.ts'
import { ItemKind } from './types.ts'

export const building: ItemKind = {
  id: 'building',
  noun: () => t('userlayers.kind.building', 'building'),
  what: () => t('userlayers.what.building', 'Building'),
  drawn: 'standard',
  thumbnail: () => toolIcon('building', 16),
  coloured: () => true,
  movable: false,
  filters: () => ['graphics'],
  card: (item) => (item.properties.floors ? [floorRow(item)] : [])
}

/** "Floor": a chip a floor, the one shown lit; clicked again, hidden. */
function floorRow(item: UserFeature): HTMLElement {
  const row = el('.oim-indoor-floors')
  const draw = () =>
    row.replaceChildren(
      el('span.oim-indoor-floors-label', t('indoor.floors', 'Floor')),
      el(
        '.oim-chips',
        (item.properties.floors?.levels ?? []).map((level) =>
          toggleChip(
            String(level),
            shownFloor(item.id) === level,
            (on) => {
              showFloor(item.id, on ? level : null)
              draw()
            },
            floorLabel(level)
          )
        )
      )
    )
  draw()
  return row
}
