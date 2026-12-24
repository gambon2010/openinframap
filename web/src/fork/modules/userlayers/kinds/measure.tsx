// Fork: a measurement: a distance (each leg's length and bearing, marks along the
// way), an area (and its perimeter) or range rings round a point. Drawn by
// map/render.ts from measure/features.ts; its points are moved like a drawing's. What its
// card adds: measure-card.tsx.
import { t } from '../../../core/i18n.ts'
import { measurePrefs } from '../../../services/measure-prefs.ts'
import { measurementOf, summary } from '../measure/features.ts'
import { LIST_ICON, ToolIcon } from '../ui/tool-icons.tsx'
import { LegsCard, RingsCard, SightCard } from './measure-card.tsx'
import type { Item, ItemKind } from './types.ts'

// Their pictures (ui/tool-icons.tsx), the measuring tools'.
const ICONS = {
  distance: 'measure-distance',
  area: 'measure-area',
  rings: 'measure-rings',
  sight: 'measure-sight'
}

// In sentences ("…a distance"), and as a label ("Distance: 3 km").
const NAMES = () => ({
  distance: t('userlayers.kind.measure-distance', 'distance'),
  area: t('userlayers.kind.measure-area', 'measured area'),
  rings: t('userlayers.kind.measure-rings', 'range rings'),
  sight: t('userlayers.kind.measure-sight', 'line of sight')
})
const LABELS = () => ({
  distance: t('userlayers.what.measure-distance', 'Distance'),
  area: t('userlayers.what.measure-area', 'Measured area'),
  rings: t('userlayers.what.measure-rings', 'Range rings'),
  sight: t('userlayers.what.measure-sight', 'Line of sight')
})

const typeOf = (item: Item) => item.properties.measure ?? 'distance'

export const measure: ItemKind = {
  id: 'measure',
  noun: (item) => NAMES()[typeOf(item)],
  what: (item) => {
    const m = measurementOf(item)
    return m ? `${LABELS()[m.type]}: ${summary(m, measurePrefs.north)}` : LABELS()[typeOf(item)]
  },
  drawn: 'measure',
  thumbnail: (item) => <ToolIcon id={ICONS[typeOf(item)]} size={LIST_ICON} />,
  coloured: (p) => p.measure !== 'sight',
  pointsOnly: (item) => typeOf(item) === 'sight',
  filters: () => ['graphics'],
  card: (item, update, setGeometry) => {
    const m = measurementOf(item)
    if (!m) return null
    if (m.type === 'rings') return <RingsCard item={item} update={update} />
    if (m.type === 'sight') return <SightCard measurement={m} item={item} update={update} />
    return <LegsCard measurement={m} setGeometry={setGeometry} />
  }
}
