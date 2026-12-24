// Fork: what My layers' item under the pointer is, beside it on the map (its name, type
// and details); map/interactions.ts says which.
import { Changes } from '../../../core/changes.ts'
import { useChanges } from '../../../ui/react/use-changes.ts'
import { featureLabelParts } from '../model/labels.ts'
import type { UserFeature } from '../model/model.ts'

/** From the pointer (pixels). */
const OFFSET = 14

/** The item pointed at, and where on the map. */
export class PointedItem extends Changes {
  shown: { feature: UserFeature; x: number; y: number } | null = null

  show(feature: UserFeature, x: number, y: number) {
    this.shown = { feature, x, y }
    this.notify()
  }

  hide() {
    if (!this.shown) return
    this.shown = null
    this.notify()
  }
}

export function ItemTooltip({ pointed }: { pointed: PointedItem }) {
  useChanges(pointed)
  if (!pointed.shown) return null
  const { feature, x, y } = pointed.shown
  const { name, what, detail } = featureLabelParts(feature)
  return (
    <div className="oim-ul-tooltip" style={{ left: x + OFFSET, top: y + OFFSET }}>
      <strong>{name || what}</strong>
      {name && <span>{what}</span>}
      {detail && <small>{detail}</small>}
    </div>
  )
}
