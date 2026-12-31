// Fork: a plant's card: the tanks and silos inside it, which the map leaves to it
// (schema/fork/site-plants.sql).
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import type { Vessels } from '../../services/place-facts.ts'
import { usePlaceFacts } from '../../ui/react/use-place-facts.ts'
import { DetailsLine } from '../../ui/details.tsx'
import { contentLabel } from './tanks.ts'

export function VesselsRow({ feature }: { feature: MapGeoJSONFeature }) {
  const vessels = usePlaceFacts(feature)?.vessels
  if (!vessels?.length) return null
  return (
    <DetailsLine
      label={t('sites.vessels.label', 'Inside')}
      value={vessels.map((some) => (
        <div key={`${some.what} ${some.content}`}>{vesselsLabel(some)}</div>
      ))}
    />
  )
}

/** "Storage tanks: 12 (Diesel)". */
export function vesselsLabel({ what, content, count }: Vessels): string {
  if (what === 'silo') return t('sites.vessels.silos', 'Silos: {{count}}', { count: String(count) })
  const held = content ? contentLabel(content) : t('sites.vessels.not-given', 'contents not given')
  return t('sites.vessels.tanks', 'Storage tanks: {{count}} ({{held}})', { count: String(count), held })
}
