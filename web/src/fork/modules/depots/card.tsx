// Fork: a depot's card: what it's used for, what says so (the sentence, with its
// document), who runs it and who is there.
import type { ReactNode } from 'react'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import { DetailsCard, type DetailsRow } from '../../ui/details.tsx'
import { DEPOTS_LAYER } from './depots.constants.ts'
import { basisLabel, mayStore, labelOfUse } from './words.ts'

type Properties = MapGeoJSONFeature['properties']
type Clicked = Pick<MapGeoJSONFeature, 'layer' | 'properties'>

/** The card; undefined for a feature of other layers. */
export function depotCard(feature: Clicked): ReactNode | undefined {
  const title = depotTitle(feature)
  if (title === undefined) return undefined
  return (
    <DetailsCard
      title={title}
      rows={depotRows(feature.properties)}
      source={t(
        'depots.source',
        'From Géorisques (classified installations), INSEE (SIRENE) and the Ministry of Agriculture (DGAL).'
      )}
    />
  )
}

/** Its title without its card; undefined for a feature of other layers. */
export function depotTitle(feature: Clicked): string | undefined {
  return feature.layer.id === DEPOTS_LAYER ? String(feature.properties.name) : undefined
}

function depotRows(p: Properties): DetailsRow[] {
  return [
    [t('depots.used-for', 'Used for'), labelOfUse(p.use)],
    [t('depots.goods', 'Goods'), p.goods],
    [t('depots.tenants', 'Who is there'), p.tenants],
    [t('depots.why', 'What says so'), p.basis && <Why p={p} />],
    [t('depots.activity', "Operator's activity"), p.activity],
    [t('depots.left', 'Operator'), p.company_closed && companyLeft(p.company_closed)],
    [t('depots.also-here', 'Also registered here'), p.also_here],
    [t('depots.may-store', 'Allowed to store'), mayStore(p.rubriques)],
    [t('depots.volume', 'Volume'), p.volume && `${Number(p.volume).toLocaleString()} m³`],
    [t('depots.building', 'Building'), p.building_area && `${Number(p.building_area).toLocaleString()} m²`],
    [t('extra.icpe.seveso', 'Seveso'), p.seveso],
    [t('extra.icpe.commune', 'Commune'), p.commune]
  ]
}

function companyLeft(date: string): string {
  return t('depots.company-left', 'Closed here on {{date}}: it may have changed hands', { date })
}

/** "Stated in an official document, 2025-03-04", the sentence, the link. */
function Why({ p }: { p: Properties }) {
  return (
    <>
      <div>{[basisLabel(p.basis), p.said].filter(Boolean).join(', ')}</div>
      {p.why && <q>{p.why}</q>}
      {p.url && (
        <div>
          <a href={p.url} target="_blank" rel="noreferrer">
            {t('depots.open', 'Open it (online)')}
          </a>
        </div>
      )}
    </>
  )
}
