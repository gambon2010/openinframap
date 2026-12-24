// Fork: a building copied from the map (the copy tool, map/tools/copy.ts): its exact
// outline, drawn as an area in its colour, its name written in it. Its shape is the
// building's: it can't be dragged or reshaped (no handles), only named, coloured,
// noted, moved to another layer or deleted. Copied with its floor plan: its card offers
// its floors (one shown at a time).
import { useState } from 'react'
import { t } from '../../../core/i18n.ts'
import { FloorChips } from '../../../ui/floor-chips.tsx'
import { showFloor, shownFloor } from '../map/floors.ts'
import { LIST_ICON, ToolIcon } from '../ui/tool-icons.tsx'
import type { ItemKind } from './types.ts'

export const building: ItemKind = {
  id: 'building',
  noun: () => t('userlayers.kind.building', 'building'),
  what: () => t('userlayers.what.building', 'Building'),
  drawn: 'standard',
  thumbnail: () => <ToolIcon id="building" size={LIST_ICON} />,
  coloured: () => true,
  movable: false,
  filters: () => ['graphics'],
  card: ({ id, properties }) => properties.floors && <Floors itemId={id} levels={properties.floors.levels} />
}

function Floors({ itemId, levels }: { itemId: string; levels: number[] }) {
  const [shown, setShown] = useState(shownFloor(itemId) ?? null)
  const show = (level: number | null) => {
    showFloor(itemId, level)
    setShown(level)
  }
  return <FloorChips levels={levels} shown={shown} onShow={show} />
}
