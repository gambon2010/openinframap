// Fork: a landmark's card: a peak's altitude, a tower's height, what a repeater's place
// has (each one's frequencies, tone and mode).
import type { ReactNode } from 'react'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import { formatHeight } from '../../services/elevation.ts'
import { DetailsCard, type DetailsRow } from '../../ui/details.tsx'
import { PEAKS_LAYER, REPEATERS_LAYER, TOWERS_LAYER } from './landmarks.constants.ts'

type Properties = MapGeoJSONFeature['properties']

/** One repeater or beacon at a place (scripts/extradata/ref_repeaters.py); what isn't
 * said is left out. Frequencies in MHz, the tone in Hz, the power in watts. */
interface Repeater {
  callsign: string
  active: boolean
  beacon?: true
  band?: string
  out?: number
  in?: number
  tone?: number
  mode?: string
  power?: number
}

export function kindLabel(kind: string): string {
  const labels: Record<string, string> = {
    peak: t('landmarks.peak', 'Peak'),
    volcano: t('landmarks.volcano', 'Volcano'),
    pass: t('landmarks.pass', 'Pass'),
    mast: t('landmarks.mast', 'Mast'),
    tower: t('landmarks.tower', 'Tower'),
    steeple: t('landmarks.steeple', 'Church tower'),
    water_tower: t('landmarks.water-tower', 'Water tower'),
    lighthouse: t('landmarks.lighthouse', 'Lighthouse')
  }
  return labels[kind] ?? kind
}

/** The card; undefined for a feature of other layers. */
export function landmarkCard(
  feature: Pick<MapGeoJSONFeature, 'layer' | 'properties'>
): ReactNode | undefined {
  const title = landmarkTitle(feature)
  if (title === undefined) return undefined
  const p = feature.properties
  if (feature.layer.id === REPEATERS_LAYER)
    return (
      <DetailsCard
        title={title}
        rows={repeaterRows(p)}
        source={t(
          'landmarks.repeaters-source',
          'From the REF (r-e-f.org), the French amateur radio society.'
        )}
      />
    )
  return <DetailsCard title={title} rows={heightRows(p)} />
}

/** Its title without its card; undefined for a feature of other layers. */
export function landmarkTitle(feature: Pick<MapGeoJSONFeature, 'layer' | 'properties'>): string | undefined {
  const p = feature.properties
  switch (feature.layer.id) {
    case PEAKS_LAYER:
    case TOWERS_LAYER:
      return p.name || kindLabel(p.kind)
    case REPEATERS_LAYER:
      return String(p.callsigns)
    default:
      return undefined
  }
}

function heightRows(p: Properties): DetailsRow[] {
  const isTower = p.kind !== 'pass' && p.kind !== 'peak' && p.kind !== 'volcano'
  const height = p.metres === undefined ? null : formatHeight(Number(p.metres))
  const altitude = p.from_terrain ? t('landmarks.about', 'about {{height}}', { height }) : height
  return [
    [t('info.type'), p.name && kindLabel(p.kind)],
    [t('landmarks.altitude', 'Altitude'), !isTower && altitude],
    [t('landmarks.height', 'Height'), isTower && height],
    [t('info.operator'), p.operator]
  ]
}

/** The place, then a row for each repeater there: its callsign and what it does. */
export function repeaterRows(p: Properties): DetailsRow[] {
  const repeaters: Repeater[] = JSON.parse(String(p.repeaters))
  return [
    [t('landmarks.place', 'Place'), p.town],
    [t('landmarks.locator', 'Locator'), p.locator],
    ...repeaters.map((repeater, at): DetailsRow => [
      `${at + 1}. ${repeater.callsign}`,
      <RepeaterLines key={at} {...repeater} />
    ])
  ]
}

function RepeaterLines(repeater: Repeater) {
  const { band, mode, beacon, active, power } = repeater
  const what = [
    beacon && t('landmarks.beacon', 'Beacon'),
    mode !== 'Balise' && mode,
    band,
    power && `${power} W`,
    !active && t('landmarks.off-air', 'off the air')
  ]
  return (
    <>
      <div>{what.filter(Boolean).join(', ')}</div>
      <div>{frequencies(repeater)}</div>
    </>
  )
}

/** "Out 145.6 MHz, in 145 MHz, tone 67 Hz"; one frequency when it answers on its own. */
function frequencies({ out, in: input, tone }: Repeater): string {
  const mhz = (value: number) => `${value} MHz`
  const parts = [
    out !== undefined &&
      (out === input ? mhz(out) : t('landmarks.out', 'out {{frequency}}', { frequency: mhz(out) })),
    input !== undefined && out !== input && t('landmarks.in', 'in {{frequency}}', { frequency: mhz(input) }),
    tone !== undefined && t('landmarks.tone', 'tone {{hertz}} Hz', { hertz: tone })
  ]
  return parts.filter(Boolean).join(', ')
}
