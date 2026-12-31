// Fork: what the official lists say of a place (web-backend official_facts.py): who it's for,
// how many places, its fuels; and what they and OpenStreetMap both say, each value with who
// says it.
import type { ReactNode } from 'react'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import type { OfficialEntry, Said } from '../../services/place-facts.ts'
import { usePlaceFacts } from '../../ui/react/use-place-facts.ts'
import { DetailsLine, type DetailsRow } from '../../ui/details.tsx'
import { site_category_label, site_kind_label } from './kinds.ts'
import { SHELTER } from './shelters.ts'

/** The phone and opening hours, from whichever source has them. */
export function ContactRows({ feature }: { feature: MapGeoJSONFeature }) {
  const official = usePlaceFacts(feature)?.official
  if (!official) return null
  const { phones, opening_hours } = official
  return (
    <>
      {phones.length > 0 && <DetailsLine label={t('info.phone', 'Phone')} value={<Values said={phones} />} />}
      {opening_hours.length > 0 && (
        <DetailsLine
          label={t('info.opening-hours', 'Opening hours')}
          value={<Values said={opening_hours} />}
        />
      )}
    </>
  )
}

export function OfficialEntries({ feature }: { feature: MapGeoJSONFeature }) {
  const official = usePlaceFacts(feature)?.official
  if (!official) return null
  const { entries, unlisted } = official
  return (
    <>
      {unlisted && (
        <p>{t('sites.official.unlisted', 'No longer in the official list: it may have closed.')}</p>
      )}
      {entries.map((entry) => (
        <section key={entry.number}>
          <h4>{t('sites.official.entry', 'Official list ({{list}})', { list: entry.list })}</h4>
          <Rows rows={entryRows(entry)} />
        </section>
      ))}
    </>
  )
}

function Rows({ rows }: { rows: DetailsRow[] }) {
  const told = rows.filter(([, value]) => value)
  if (!told.length) return null
  return (
    <table className="item_info">
      <tbody>
        {told.map(([label, value]) => (
          <DetailsLine key={label} label={label} value={value} />
        ))}
      </tbody>
    </table>
  )
}

/** A value a line, with its sources when they differ. */
function Values({ said }: { said: Said[] }): ReactNode {
  return said.map(({ value, sources }) => (
    <div key={value}>{said.length > 1 ? `${value} (${sources.join(', ')})` : value}</div>
  ))
}

export function entryRows(entry: OfficialEntry): DetailsRow[] {
  return [
    [t('info.name'), entry.name],
    [t('info.type'), entry.category],
    [t('info.operator'), entry.operator !== entry.name && entry.operator],
    [t('sites.official.for', 'For'), entry.publics?.join(', ')],
    [t('sites.official.ages', 'Ages'), entry.ages && agesLabel(entry.ages)],
    [t('sites.official.places', 'Places'), entry.places],
    [t('sites.official.fuels', 'Fuels'), entry.fuels?.join(', ')],
    [t('sites.official.services', 'Services'), entry.services?.join(', ')],
    [
      t('sites.official.card-payment', 'Card payment'),
      entry.day_and_night && t('sites.official.day-and-night', 'Day and night')
    ],
    [addressLabel(entry.kind), entry.address],
    [t('sites.official.opened', 'Opened'), entry.opened],
    [t('sites.official.number', 'Official number'), entry.number]
  ]
}

/** Many shelters house people in flats around the town, and give one address. */
function addressLabel(kind: string): string {
  return kind === SHELTER
    ? t('sites.official.declared-address', 'Address, as declared')
    : t('sites.official.address', 'Address')
}

function agesLabel([youngest, oldest]: [number, number]): string {
  return t('sites.official.ages-from-to', '{{youngest}} to {{oldest}}', {
    youngest: String(youngest),
    oldest: String(oldest)
  })
}

/** An entry the map doesn't draw as it's in doubt, found by the search. */
export function doubtfulLabel(kind: string): string {
  const what = kind === SHELTER ? site_category_label(SHELTER) : site_kind_label(kind)
  return t('sites.official.doubtful', '{{kind}} (official list, to be checked)', { kind: what })
}
