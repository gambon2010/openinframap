// Fork: what a card says of a shop, a restaurant, a service: open or closed, where, its
// phone and website, then what its trade calls for. The same for a search result, a sign on
// the map and a line of a building's "What's inside".
import type { ReactNode } from 'react'
import { t } from '../core/i18n.ts'
import type { PoiDetails } from '../types.ts'
import type { DetailsRow } from './details.tsx'
import { OpeningHours } from './opening-hours.tsx'
import './place-card.css'

export function placeRows(details: PoiDetails): DetailsRow[] {
  return [
    [t('place.hours', 'Opening hours'), hours(details)],
    [t('place.address', 'Address'), details.address],
    [t('place.phone', 'Phone'), details.phone],
    [t('place.website', 'Website'), details.website && <Website address={details.website} />],
    [t('place.cuisine', 'Cuisine'), details.cuisine && listed(details.cuisine)],
    [t('place.offers', 'Offers'), offers(details)],
    [t('place.wheelchair', 'Wheelchair'), wheelchairWords(details.wheelchair)],
    [t('place.payment', 'Payment'), paymentWords(details)]
  ]
}

function hours({ opening_hours, department, hours_checked }: PoiDetails): ReactNode {
  if (!opening_hours) return undefined
  return (
    <OpeningHours
      said={[{ value: opening_hours, sources: [] }]}
      department={department}
      checked={hours_checked}
    />
  )
}

function Website({ address }: { address: string }) {
  return (
    <a className="oim-place-website" href={webAddress(address)} target="_blank" rel="noopener noreferrer">
      {address}
    </a>
  )
}

/** A website as a link: some are given without "https://", and would open on the map's own. */
export function webAddress(given: string): string {
  return /^https?:\/\//i.test(given) ? given : `https://${given}`
}

/** "italian;pizza", "french_tacos" as people read them. */
function listed(given: string): string {
  const words = given.split(';').map((word) => word.trim().replaceAll('_', ' '))
  return words.filter(Boolean).join(', ')
}

/** Said to have it, in whatever way ("only", "wlan", "sidewalk"). */
const has = (value: string | undefined) => !!value && value !== 'no'

function offers({ takeaway, delivery, outdoor_seating, internet_access }: PoiDetails): string | undefined {
  const all = [
    takeaway === 'only' && t('place.takeaway-only', 'takeaway only'),
    takeaway !== 'only' && has(takeaway) && t('place.takeaway', 'takeaway'),
    has(delivery) && t('place.delivery', 'delivery'),
    has(outdoor_seating) && t('place.outdoor-seating', 'outdoor seating'),
    has(internet_access) && t('place.internet', 'internet access')
  ]
  return all.filter(Boolean).join(', ') || undefined
}

function wheelchairWords(wheelchair: string | undefined): string | undefined {
  const words: Record<string, string> = {
    yes: t('place.wheelchair-yes', 'Gets in'),
    designated: t('place.wheelchair-yes', 'Gets in'),
    limited: t('place.wheelchair-limited', 'Gets in partly'),
    no: t('place.wheelchair-no', "Doesn't get in")
  }
  return wheelchair && words[wheelchair]
}

function paymentWords({ cash, cards }: PoiDetails): string | undefined {
  if (has(cash) && has(cards)) return t('place.cash-and-card', 'Cash and card')
  if (cards === 'no') return t('place.no-card', 'No card')
  if (cash === 'no') return t('place.no-cash', 'No cash')
  if (has(cards)) return t('place.card', 'Card')
  return has(cash) ? t('place.cash', 'Cash') : undefined
}
