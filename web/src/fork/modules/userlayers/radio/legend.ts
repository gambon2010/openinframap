// Fork: radios' reaches on a printed map's legend (services/legend.ts): the strengths'
// colours, when one is in the printed area.
import type { LngLatBounds } from 'maplibre-gl'
import { t } from '../../../core/i18n.ts'
import type { LegendEntry, LegendSection } from '../../../services/legend.ts'
import { reflectedName, stepName } from './radio-card.tsx'
import type { Reach } from './reaches.ts'

const SWATCH_PX = 24
/** After My layers' own sections (map/legend.ts: 20). */
const ORDER = 21

export function reachLegend(drawn: Reach[], area: LngLatBounds): LegendSection[] {
  const printed = drawn.filter(({ bounds: [west, south, east, north] }) =>
    area.intersects([west, south, east, north])
  )
  if (!printed.length) return []
  const { steps } = printed[0]
  const entries: LegendEntry[] = [...steps]
    .reverse()
    .map(({ name, colour }) => ({ label: stepName(name), colour, shape: 'area' }))
  if (printed.some((reach) => reach.reflected_km2 > 0))
    entries.push({ label: reflectedName(), svg: hatchedSvg(steps[0].colour) })
  return [{ title: t('userlayers.radio.legend', 'Radio reach'), entries, order: ORDER }]
}

function hatchedSvg(colour: string): string {
  const lines = [0, 8, 16, 24, 32, 40].map((x) => `M${x} 0L${x - SWATCH_PX} ${SWATCH_PX}`).join('')
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SWATCH_PX}" height="${SWATCH_PX}">` +
    `<path d="${lines}" stroke="${colour}" stroke-width="4"/></svg>`
  )
}
