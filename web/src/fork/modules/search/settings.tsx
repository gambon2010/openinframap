// Fork: Settings → Search: how far "a kind near a place" reaches by default ("pharmacie
// près de Molsheim"; a distance typed in the query overrides it: web-backend
// search/nearby.py), and whether closed companies are found (search/companies.py).
// Remembered in this browser (core/storage.ts).
import './search.css'
import { useState } from 'react'
import { t } from '../../core/i18n.ts'
import { readText, writeText } from '../../core/storage.ts'
import { useCommitted } from '../../ui/react/committed.ts'
import {
  CLOSED_COMPANIES_KEY,
  NEAR_KM_DEFAULT,
  NEAR_KM_KEY,
  NEAR_KM_MAX,
  NEAR_KM_MIN
} from './search.constants.ts'

/** The distance "near" reaches (km): the setting, else the default. */
export function nearKm(): number {
  const stored = Number(readText(NEAR_KM_KEY))
  return Number.isFinite(stored) && stored >= NEAR_KM_MIN && stored <= NEAR_KM_MAX ? stored : NEAR_KM_DEFAULT
}

/** Whether closed companies are found too (shown until the setting hides them). */
export function closedCompaniesShown(): boolean {
  return readText(CLOSED_COMPANIES_KEY) !== 'hidden'
}

/** The Settings window's Search section. */
export function SearchSettings() {
  const [km, setKm] = useState(nearKm)
  const [closed, setClosed] = useState(closedCompaniesShown)
  const field = useCommitted<HTMLInputElement>(String(km), (text, input) => {
    const given = Math.round(Number(text))
    if (given >= NEAR_KM_MIN && given <= NEAR_KM_MAX) writeText(NEAR_KM_KEY, String(given))
    setKm(nearKm())
    // Out of bounds: the one kept, shown again.
    input.value = String(nearKm())
  })
  const showClosed = (shown: boolean) => {
    writeText(CLOSED_COMPANIES_KEY, shown ? 'shown' : 'hidden')
    setClosed(shown)
  }
  return (
    <section className="oim-search-settings">
      <h3>{t('search.settings.title', 'Search')}</h3>
      <label className="oim-search-settings-row">
        {t('search.settings.near', '"Near" reaches (km)')}
        <input type="number" min={NEAR_KM_MIN} max={NEAR_KM_MAX} step={1} defaultValue={km} ref={field} />
      </label>
      <p className="oim-search-settings-note">
        {t(
          'search.settings.near-note',
          '"pharmacie près de Molsheim", "hospital near Colmar": that kind within this distance. A distance typed in the search ("pharmacie à 5 km de Molsheim") wins.'
        )}
      </p>
      <label className="oim-search-settings-row">
        <input type="checkbox" checked={closed} onChange={(event) => showClosed(event.target.checked)} />
        {t('search.settings.closed', 'Find closed companies too')}
      </label>
      <p className="oim-search-settings-note">
        {t(
          'search.settings.closed-note',
          'Companies that have closed come after the open ones, marked "closed in" their year.'
        )}
      </p>
    </section>
  )
}
