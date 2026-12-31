// Fork: the card of a feature from outside OpenStreetMap (the extra_* layers), with
// where its data comes from (shown with the debug info: ui/details.tsx).
import type { ReactNode } from 'react'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import { DetailsCard, type DetailsRow } from '../../ui/details.tsx'
import { RADIO_PREFIX } from './extra.constants.ts'
import { radioRows, radioTitle } from './radio.ts'
import { icpe_category_label } from './style.ts'

type Properties = MapGeoJSONFeature['properties']

/** The sources extra_data.py can import, for the card's note. */
const SOURCES: { [id: string]: { name: string; url: string; licence: string } } = {
  'fr-agence-ore': {
    name: 'Agence ORE',
    url: 'https://opendata.agenceore.fr',
    licence: 'Licence Ouverte 2.0'
  },
  'fr-georisques-icpe': {
    name: 'Géorisques',
    url: 'https://www.georisques.gouv.fr',
    licence: 'Licence Ouverte 2.0'
  },
  'fr-anfr': {
    name: 'ANFR',
    url: 'https://www.anfr.fr',
    licence: 'Licence Ouverte 2.0'
  }
}
const GEORISQUES_SITE = 'https://www.georisques.gouv.fr/risques/installations/donnees/details/'

/** The card; undefined for a feature of other layers. */
export function extraCard(feature: MapGeoJSONFeature): ReactNode | undefined {
  const id = feature.layer.id
  if (!id.startsWith('extra_')) return undefined
  const p = feature.properties
  const [title, rows] = describe(id, p)
  return <DetailsCard title={title} rows={rows} source={<Source p={p} />} />
}

/** Its title without its card (several things listed together); undefined for a feature of
 * other layers. */
export function extraTitle(feature: Pick<MapGeoJSONFeature, 'layer' | 'properties'>): string | undefined {
  const id = feature.layer.id
  return id.startsWith('extra_') ? describe(id, feature.properties)[0] : undefined
}

/** A feature's title and rows, by its layer. */
function describe(id: string, p: Properties): [title: string, rows: DetailsRow[]] {
  if (id.startsWith(RADIO_PREFIX)) return [radioTitle(p), radioRows(p)]
  if (id.startsWith('extra_icpe'))
    return [p.name || icpe_category_label(p.category), [...icpeRows(p), ...commonRows(p)]]
  const biomethane = t('extra.biomethane', 'Biomethane injection point')
  if (id.startsWith('extra_gas_biomethane'))
    return [p.name || biomethane, [[t('info.type'), biomethane], ...biomethaneRows(p), ...commonRows(p)]]
  const pressure = id.startsWith('extra_gas_pipeline') ? [pressureRow(p)] : []
  return [networkTitle(id, p), [...networkRows(p), ...pressure, ...commonRows(p)]]
}

/** What a network's feature is (a line by its voltage). */
function networkTitle(id: string, p: Properties): string {
  if (id.startsWith('extra_gas_pipeline')) return t('extra.gas-pipe', 'Gas distribution pipe')
  if (id.startsWith('extra_power_substation')) return t('extra.substation', 'Distribution substation')
  if (p.voltage_class === 'BT') return t('extra.line-bt', 'Low-voltage line')
  if (p.voltage_class === 'HTA') return t('extra.line-hta', 'Medium-voltage line')
  return t('extra.line', 'Distribution line')
}

function networkRows(p: Properties): DetailsRow[] {
  return [
    [t('info.name'), p.name],
    [t('extra.voltage-class', 'Voltage class'), voltageClass(p.voltage_class)],
    [t('extra.kind', 'Kind'), p.kind]
  ]
}

function voltageClass(given: string | undefined): string | undefined {
  if (given === 'HTA') return t('extra.hta', 'HTA (medium voltage, usually 20 kV)')
  if (given === 'BT') return t('extra.bt', 'BT (low voltage, 230/400 V)')
  return given
}

function pressureRow(p: Properties): DetailsRow {
  const pressure = p.pressure_published || t('extra.pressure-unknown', 'Not published')
  return [t('extra.pressure', 'Pressure'), pressure]
}

function biomethaneRows(p: Properties): DetailsRow[] {
  return [
    [t('extra.capacity', 'Capacity'), p.capacity && `${Math.round(p.capacity)} ${p.capacity_unit}`],
    [t('extra.feedstock', 'Feedstock'), p.feedstock],
    [t('extra.process', 'Process'), p.process],
    [t('extra.network', 'Gas network'), [p.network, p.network_operator].filter(Boolean).join(', ')],
    [t('extra.opened', 'In service since'), p.opened]
  ]
}

/** What the register says of an installation. */
export function icpeRows(p: Properties): DetailsRow[] {
  return [
    [t('info.type'), icpe_category_label(p.category)],
    [t('extra.icpe.seveso', 'Seveso'), p.seveso !== 'Non Seveso' && p.seveso],
    [t('extra.icpe.regime', 'Regime'), p.regime],
    [t('extra.icpe.status', 'Status'), p.status],
    [t('extra.icpe.activities', 'Activities'), p.activities && <Activities given={String(p.activities)} />],
    [t('extra.icpe.inspections', 'Inspections'), inspections(p)],
    [t('extra.icpe.commune', 'Commune'), p.commune],
    [
      t('extra.icpe.details', 'Details'),
      p.aiot && <NewTab url={GEORISQUES_SITE + p.aiot} name="Géorisques" />
    ]
  ]
}

/** An installation's activities, a line each ("a; b"). */
function Activities({ given }: { given: string }) {
  return given.split('; ').map((activity, at) => <div key={at}>{activity}</div>)
}

/** "3, last 2024-05-01". */
function inspections(p: Properties): string | undefined {
  if (!p.inspections) return undefined
  if (!p.last_inspection) return String(p.inspections)
  return `${p.inspections}, ${t('extra.icpe.last', 'last')} ${p.last_inspection}`
}

function commonRows(p: Properties): DetailsRow[] {
  return [
    [t('info.operator'), p.operator],
    [t('info.location'), p.location && t('location.' + p.location, p.location)]
  ]
}

/** "Not from OpenStreetMap: open data from Agence ORE (Licence Ouverte 2.0), updated …" */
function Source({ p }: { p: Properties }) {
  const source = SOURCES[p.source]
  return (
    <>
      {t('extra.notice', 'Not from OpenStreetMap: open data from')}{' '}
      {source ? <NewTab url={source.url} name={source.name} /> : p.source}
      {source && ` (${source.licence})`}
      {p.updated && `, ${t('extra.updated-on', 'updated {{date}}', { date: p.updated })}`}
    </>
  )
}

function NewTab({ url, name }: { url: string; name: string }) {
  return (
    <a href={url} target="_blank" rel="noreferrer">
      {name}
    </a>
  )
}
