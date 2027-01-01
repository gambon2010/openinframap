// Fork: the card of a shop, a restaurant, a service clicked on the map.
import type { ReactNode } from 'react'
import i18next from 'i18next'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import { capitalised } from '../../core/words.ts'
import type { PoiDetails } from '../../types.ts'
import { DetailsCard } from '../../ui/details.tsx'
import { placeRows } from '../../ui/place-card.tsx'
import { SHOPS_LAYER } from './shops.constants.ts'

type Clicked = Pick<MapGeoJSONFeature, 'layer' | 'properties'>

/** The card; undefined for a feature of other layers. */
export function shopCard(feature: Clicked): ReactNode | undefined {
  const title = shopTitle(feature)
  if (title === undefined) return undefined
  const { properties } = feature
  const what: [string, ReactNode] = [t('shops.what', 'What'), kindWords(properties)]
  // The tile's fields are the card's (schema/fork/poi.sql, the view shop).
  return <DetailsCard title={title} rows={[what, ...placeRows(properties as PoiDetails)]} />
}

/** Its title without its card; undefined for a feature of other layers. */
export function shopTitle(feature: Clicked): string | undefined {
  return feature.layer.id === SHOPS_LAYER ? String(feature.properties.name) : undefined
}

/** "Boulangerie" or "Bakery" for the commonest kinds, else as OpenStreetMap writes it. */
function kindWords({ kind_fr, kind_en, what }: Clicked['properties']): string {
  const word = i18next.language?.startsWith('fr') ? kind_fr : kind_en
  return capitalised(word ?? String(what).replaceAll('_', ' '))
}
