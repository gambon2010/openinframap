// Fork: Settings → Search: how far "a kind near a place" reaches by default ("pharmacie
// près de Molsheim"; a distance typed in the query overrides it: web-backend
// search/nearby.py), and whether closed companies are found (search/companies.py).
// Remembered in this browser (core/storage.ts).
import './search.css'
import { el } from 'redom'
import { t } from '../../core/i18n.ts'
import { readText, writeText } from '../../core/storage.ts'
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
export function searchSettings(): { el: HTMLElement; refresh: () => void } {
  const input = el('input', {
    type: 'number',
    min: NEAR_KM_MIN,
    max: NEAR_KM_MAX,
    step: 1
  }) as HTMLInputElement
  input.addEventListener('change', () => {
    const km = Math.round(Number(input.value))
    if (km >= NEAR_KM_MIN && km <= NEAR_KM_MAX) writeText(NEAR_KM_KEY, String(km))
    input.value = String(nearKm())
  })
  const closed = el('input', { type: 'checkbox' }) as HTMLInputElement
  closed.addEventListener('change', () =>
    writeText(CLOSED_COMPANIES_KEY, closed.checked ? 'shown' : 'hidden')
  )
  const section = el(
    'section.oim-search-settings',
    el('h3', t('search.settings.title', 'Search')),
    el('label.oim-search-settings-row', t('search.settings.near', '"Near" reaches (km)'), input),
    el(
      'p.oim-search-settings-note',
      t(
        'search.settings.near-note',
        '"pharmacie près de Molsheim", "hospital near Colmar": that kind within this distance. A distance typed in the search ("pharmacie à 5 km de Molsheim") wins.'
      )
    ),
    el('label.oim-search-settings-row', closed, t('search.settings.closed', 'Find closed companies too')),
    el(
      'p.oim-search-settings-note',
      t(
        'search.settings.closed-note',
        'Companies that have closed come after the open ones, marked "closed in" their year.'
      )
    )
  )
  const refresh = () => {
    input.value = String(nearKm())
    closed.checked = closedCompaniesShown()
  }
  return { el: section, refresh }
}
