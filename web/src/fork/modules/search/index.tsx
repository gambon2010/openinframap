// Fork: search additions. The backend also finds places (schema/fork/places.sql) and
// everything else with a name (schema/fork/search.sql); these say what each result is.
// Picking one leaves the layers as they are: the details panel pins it (details/).
import { formatDistance } from '../../core/earth.ts'
import { groundDistance } from '../../core/geo.ts'
import { t } from '../../core/i18n.ts'
import { ForkModule } from '../../types.ts'
import type OIMSearch from '../../../search/search.ts'
import type { SearchResult } from '../../../search/search.ts'
import type { BackendSearchResult } from '../../types.ts'
import { addSettingsSection } from '../../ui/settings.tsx'
import { slotIn } from '../../ui/react/mount.tsx'
import { boundsParam, inViewOnly, InViewChip } from './in-view.tsx'
import PhotonSearch from './photon.ts'
import { fitExtent, placeDescription } from './places.ts'
import { recentSearches, rememberSearch } from './recent.ts'
import { SEARCH_CONTROL, SEARCH_INPUT, SETTINGS_ORDER } from './search.constants.ts'
import { closedCompaniesShown, nearKm, SearchSettings } from './settings.tsx'

// The search box, once it has had the focus (searched again when "in view" changes).
let searchBox: OIMSearch | undefined

// What the named features of schema/fork/search.sql are (critical sites: fork/sites).
function feature_kind_label(kind: string): string {
  return (
    {
      power_line: t('search.kind.power-line', 'Power line'),
      power_tower: t('search.kind.power-tower', 'Tower, numbered along its line'),
      building: t('search.kind.building-number', 'Building, numbered in its area'),
      named_building: t('search.kind.named-building', 'Building'),
      generator: t('search.kind.generator', 'Generator'),
      switchgear: t('search.kind.switchgear', 'Switchgear'),
      street_cabinet: t('search.kind.street-cabinet', 'Street cabinet'),
      telecom_building: t('search.kind.telecom-building', 'Telecoms building'),
      telecom_location: t('search.kind.telecom-location', 'Telecoms site'),
      mast: t('search.kind.mast', 'Mast'),
      antenna: t('search.kind.antenna', 'Antenna'),
      telecom_cable: t('search.kind.telecom-cable', 'Telecoms cable'),
      petroleum_site: t('search.kind.petroleum-site', 'Oil or gas site'),
      petroleum_well: t('search.kind.petroleum-well', 'Oil or gas well'),
      pipeline: t('search.kind.pipeline', 'Pipeline'),
      pipeline_feature: t('search.kind.pipeline-feature', 'Pipeline station'),
      marker: t('search.kind.marker', 'Pipeline marker'),
      pressurised_waterway: t('search.kind.pressurised-waterway', 'Penstock, water pipe'),
      pumping_station: t('search.kind.pumping-station', 'Pumping station'),
      wastewater_plant: t('search.kind.wastewater-plant', 'Wastewater plant'),
      water_treatment_plant: t('search.kind.water-treatment-plant', 'Water treatment plant'),
      water_reservoir: t('search.kind.water-reservoir', 'Water reservoir'),
      water_tower: t('search.kind.water-tower', 'Water tower'),
      water_well: t('search.kind.water-well', 'Water well'),
      icpe: t('search.kind.icpe', 'Classified installation (ICPE)'),
      biomethane_injection: t('search.kind.biomethane-injection', 'Biomethane injection point'),
      distribution_substation: t('search.kind.distribution-substation', 'Distribution substation')
    }[kind] || kind
  )
}

/** / or Ctrl+K: the search box, the cursor in it (/ not while typing elsewhere). */
export function focusSearchOnKey(e: KeyboardEvent) {
  const typing = (e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]')
  const slash = e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey
  const ctrlK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'
  const box = document.querySelector<HTMLInputElement>(SEARCH_INPUT)
  if (!(slash || ctrlK) || !box) return
  e.preventDefault()
  box.focus()
  box.select()
}

const search: ForkModule = {
  init: () => {
    document.addEventListener('keydown', focusSearchOnKey)
    const control = document.querySelector(SEARCH_CONTROL)
    if (control) slotIn(control, <InViewChip onChange={searchAgain} />)
    addSettingsSection({ content: <SearchSettings />, order: SETTINGS_ORDER })
  },
  shortcuts: () => [
    {
      keys: '/  ' + t('shortcuts.or', 'or') + '  Ctrl+K',
      does: t('shortcuts.search', 'The search box'),
      group: t('shortcuts.everywhere', 'Everywhere')
    }
  ],
  // Addresses from a Photon server, if one is configured.
  searchProviders: (language) => [new PhotonSearch(language)],
  searchSelected: (result, ctx) => {
    rememberSearch(result)
    fitExtent(result.backend, ctx.map)
  },
  searchParams: ({ map }) => ({
    near_km: String(nearKm()),
    closed: closedCompaniesShown() ? '1' : '0',
    ...(inViewOnly() ? { bounds: boundsParam(map) } : {})
  }),
  searchFocused: (box) => {
    searchBox = box
    showRecent(box)
  },

  searchDescription: (result) => {
    if (result.type === 'feature' && result.kind === 'poi') return poiDescription(result)
    const place = placeDescription(result)
    if (place !== undefined) return place
    if (result.type === 'feature' && result.kind) {
      // The town tells apart the many features with the same name ("Mairie").
      return feature_kind_label(result.kind) + (result.town ? `, ${result.town}` : '')
    }
    if (result.type === 'place' && result.place_type) return placeTypeLabel(result.place_type)
    return undefined
  }
}

/** A place's type as a person says it: the countryside's own words, else OpenStreetMap's
 * value capitalised ("Village"). */
function placeTypeLabel(type: string): string {
  if (type === 'locality') return t('search.place.locality', 'Locality (lieu-dit)')
  if (type === 'isolated_dwelling') return t('search.place.isolated-dwelling', 'Lone house')
  if (type === 'farm') return t('search.place.farm', 'Farm')
  const fallback = type.charAt(0).toUpperCase() + type.slice(1)
  return t(`search.place.${type}`, fallback)
}

/** A point of interest: what it is, and where: "Bakery, Gare Montparnasse, floor 0",
 * else "Bakery, Molsheim". */
function poiDescription(result: BackendSearchResult): string {
  const what = result.subtype ? result.subtype.charAt(0).toUpperCase() + result.subtype.slice(1) : ''
  const details = result.details ?? {}
  const floor = details.floor ? t('search.poi.floor', 'floor {{floor}}', { floor: details.floor }) : undefined
  const where = details.building ? [details.building, floor] : [result.town]
  return [what, ...where].filter(Boolean).join(', ')
}

// The same place can come from more than one provider (local database and
// Photon), or twice from one (mapped as a point and an area). Keep the
// best-scored result for each name within 5 km on the ground. Not points of
// interest (two bakeries of one chain can be a street apart) nor streets and addresses (a Rue de la
// Gare in each of two neighbouring communes).
const DUPLICATE_METRES = 5000
const NEVER_DUPLICATES = new Set(['poi', 'street', 'address'])

/** search/search.ts: results sorted best first, without duplicates. */
export function dropDuplicates(results: SearchResult[]): SearchResult[] {
  const kept: SearchResult[] = []
  for (const result of results) {
    const duplicate =
      !NEVER_DUPLICATES.has(result.backend?.kind ?? '') &&
      kept.some(
        (k) =>
          k.name.toLowerCase() === result.name.toLowerCase() &&
          groundDistance([k.longitude, k.latitude], [result.longitude, result.latitude]) < DUPLICATE_METRES
      )
    if (!duplicate) kept.push(result)
  }
  return kept
}

export default search

/** The empty box focused: the recent searches in its list. */
function showRecent(box: OIMSearch) {
  if (box.input.value.trim()) return
  const recent = recentSearches()
  if (!recent.length) return
  box.currentResults = recent
  box.updateDropdown(recent)
}

/** "In view" changed: what's typed searched again (upstream skips a query it has
 * already searched: forgotten first). */
function searchAgain() {
  if (!searchBox?.input.value.trim()) return
  searchBox.currentQuery = ''
  searchBox.input.dispatchEvent(new Event('input'))
}

/** A result's description, how far it is added when it was found near a place
 * ("Pharmacy, Dorlisheim · 1.6 km from Molsheim"): fork/index.ts, after whichever
 * module described it. */
export function withDistance(
  description: string | undefined,
  result: BackendSearchResult
): string | undefined {
  if (!result.distance) return description
  const away = t('search.distance-from', '{{distance}} from {{place}}', {
    distance: formatDistance(result.distance.metres),
    place: result.distance.from
  })
  return description ? `${description} · ${away}` : away
}
