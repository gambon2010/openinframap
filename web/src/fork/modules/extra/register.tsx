// Fork: what the register of classified installations says of a place the map shows (a
// depot, a landfill, a power plant): an entry about the place, not a dot of its own
// (schema/fork/site-records.sql).
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import type { Installation } from '../../services/place-facts.ts'
import { usePlaceFacts } from '../../ui/react/use-place-facts.ts'
import { DetailsLine } from '../../ui/details.tsx'
import { icpeRows } from './card.tsx'

export function RegisterEntries({ feature }: { feature: MapGeoJSONFeature }) {
  const facts = usePlaceFacts(feature)
  if (!facts) return null
  return (
    <>
      {facts.installations.map((entry) => (
        <Entry key={entry.aiot} entry={entry} title={t('extra.icpe.entry', 'Classified installation')} />
      ))}
      {facts.nearby && (
        <Entry
          entry={facts.nearby}
          title={t('extra.icpe.nearby', 'Classified site {{metres}} m away (the tank may be its)', {
            metres: String(facts.nearby.metres)
          })}
        />
      )}
    </>
  )
}

function Entry({ entry, title }: { entry: Installation; title: string }) {
  const rows = icpeRows(entry).filter(([, value]) => value)
  return (
    <section>
      <h4>{title}</h4>
      <table className="item_info">
        <tbody>
          <DetailsLine label={t('info.name')} value={entry.name} />
          {rows.map(([label, value]) => (
            <DetailsLine key={label} label={label} value={value} />
          ))}
        </tbody>
      </table>
    </section>
  )
}
