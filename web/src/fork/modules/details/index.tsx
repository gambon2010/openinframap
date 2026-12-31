// Fork: a clicked map feature's details in the left details panel (instead of
// upstream's popup), with the feature highlighted; a second click on it closes
// them, a click on nothing closes them (deselect.ts), and a click near a line
// selects it (near-click.ts). Search results open
// the same way. Other modules add to the details with
// addDetailsExtra (ui/details.tsx), e.g. where a power line goes. A circuit
// opened from them shows below them (circuit.ts).
import type { ReactNode } from 'react'
import type { Map, MapGeoJSONFeature } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import { ForkContext, ForkModule, type PoiDetails } from '../../types.ts'
import type { SearchResult } from '../../../search/search.ts'
import type InfoPopup from '../../../popup/infopopup.ts'
import {
  DetailsCard,
  type DetailsRow,
  FeatureDetails,
  UpstreamDetails,
  featureCard,
  featureShown
} from '../../ui/details.tsx'
import type { Details as DetailsPanel } from '../../ui/details-panel.tsx'
import { FeatureHighlight } from '../../ui/highlight.ts'
import { leftColumn } from '../../ui/left-column.tsx'
import { nothingClickableAt, selectNearLines } from './near-click.ts'
import { wholeShape } from '../../core/whole-shape.ts'
import { resultQuestion } from './whole-result.ts'
import { mapMode } from '../../services/map-mode.ts'
import { openResult } from '../../services/requests.ts'
import { menuJustDismissed } from '../../ui/context-menu.tsx'
import { deselectOnEmptyClicks } from './deselect.ts'
import { circuitBelowDetails } from './circuit.ts'
import { CompanyCard, type OpenCompany, type OpenManager } from './company.tsx'
import type { CompanyFound } from './company.types.ts'
import { CouncilSection, type OpenPerson } from './council.tsx'
import { ElectedCard } from './elected.tsx'
import { PersonCard } from './person.tsx'

// How close the map flies to a company opened from another's card (as the search box
// flies to a result: search/search.ts).
const COMPANY_ZOOM = 14
// The places whose card shows their commune's council (web-backend elected.py): a
// hamlet's or a neighbourhood's commune isn't what's named.
const COMMUNE_PLACES = new Set(['city', 'town', 'village', 'municipality'])

class Details {
  map: Map
  infoPopup: InfoPopup
  panel: DetailsPanel
  highlight: FeatureHighlight
  // The feature whose details are shown (source + osm_id), to deselect it on a second click.
  selected: string | null = null
  // The latest card asked for: one that takes longer to come doesn't replace a newer one.
  private latest = 0

  constructor(ctx: ForkContext) {
    this.map = ctx.map
    this.infoPopup = ctx.infoPopup
    this.panel = leftColumn.details
    this.highlight = leftColumn.highlight

    this.panel.onShow(() => this.latest++)
    // A circuit opened from the details ("View") shows below them.
    circuitBelowDetails(ctx.circuitInspector, this.panel)
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.panel.isOpen()) this.panel.close()
    })
    deselectOnEmptyClicks(
      this.map,
      this.panel,
      (e) =>
        !menuJustDismissed() && !mapMode.takes(e) && nothingClickableAt(this.map, ctx.clickRouter, e.point)
    )
  }

  keyOf(feature: MapGeoJSONFeature): string | null {
    return feature.properties['osm_id'] !== undefined
      ? `${feature.source}:${feature.properties['osm_id']}`
      : null
  }

  /** A feature was clicked. */
  open(feature: MapGeoJSONFeature) {
    if (import.meta.env.DEV) {
      console.info('Clicked feature on layer', feature.layer.id, '\n', feature.properties)
    }
    // A second click on the same thing (its icon or its area) deselects it.
    if (this.keyOf(feature) && this.keyOf(feature) === this.selected && this.panel.isOpen()) {
      this.panel.close()
      return
    }
    void this.show(feature)
  }

  /** Show a feature's details in the side panel and highlight it. */
  async show(feature: MapGeoJSONFeature) {
    const key = this.keyOf(feature)
    const isLatest = this.begin()
    const content = await this.contentOf(feature)
    if (!isLatest()) return
    const highlight = this.highlight
    // Show the panel first: replacing the previous details runs their close
    // callback, which clears the previous highlight.
    this.panel.show(content, () => {
      highlight.clear()
      this.selected = null
    })
    this.selected = key
    highlight.showFeature(feature)
    featureShown(feature)
  }

  /** A card is asked for: whether it still is the latest, once it can be shown. */
  private begin(): () => boolean {
    const asked = ++this.latest
    return () => asked === this.latest
  }

  /** A module's card for the feature, else upstream's details. */
  private async contentOf(feature: MapGeoJSONFeature): Promise<ReactNode> {
    const card = featureCard(feature)
    if (card !== undefined) return <FeatureDetails feature={feature} card={card} />
    return <UpstreamDetails feature={feature} element={await this.infoPopup.popupHtml(feature)} />
  }

  /**
   * A search result was picked and the map is flying to it. Open its details like
   * a click would: substations and plants are looked up on the map once it's
   * there; other results (places, coordinates, addresses) get a short panel and a
   * ring at the location.
   */
  selectSearchResult(result: SearchResult) {
    const backend = result.backend
    const target =
      backend?.id !== undefined && (backend.type === 'substation' || backend.type === 'plant')
        ? { kind: backend.type, osm_id: backend.id }
        : null
    const found = () => {
      if (!target) return null
      const prefix = target.kind === 'substation' ? 'power_substation' : 'power_plant'
      const candidates = this.map
        .queryRenderedFeatures({
          layers: this.infoPopup.layers.filter((id) => id.startsWith(prefix) && this.map.getLayer(id)),
          filter: ['==', ['get', 'osm_id'], target.osm_id]
        })
        // Prefer the area: its details are the same, and it's what gets highlighted when visible.
        .sort(
          (a, b) => Number(b.geometry.type.endsWith('Polygon')) - Number(a.geometry.type.endsWith('Polygon'))
        )
      return candidates[0] || null
    }
    const isLatest = this.begin()
    let done = false
    const open = () => {
      if (done || !isLatest()) return
      done = true
      const feature = found()
      if (feature) {
        void this.show(feature)
        return
      }
      this.showResult(result)
    }
    // After the flight, once the tiles there have loaded (or after a few seconds).
    this.map.once('moveend', () => this.map.once('idle', open))
    setTimeout(open, 6000)
  }

  /** A result's card, now: the map stays where it is. */
  showResult(result: SearchResult) {
    this.panel.show(
      <SearchResultCard
        result={result}
        openCompany={(found) => this.openCompany(found)}
        openManager={(person, name) => this.openManager(person, name)}
        openElected={(person, name) => this.openElected(person, name)}
      />,
      () => this.closeSearchResult()
    )
    this.selected = null
    if (result.backend?.outline) this.highlight.showShape(result.backend.outline)
    else this.showWholeResult(result)
  }

  /** A ring where a result is, then all of it once it comes: a street, a river... */
  private showWholeResult(result: SearchResult) {
    this.highlight.showPoint(result.longitude, result.latitude)
    const stillWanted = this.highlight.begin()
    void wholeShape(resultQuestion(result)).then((whole) => {
      if (whole && stillWanted()) this.highlight.showShape(whole.geometry)
    })
  }

  /** What closing a search result's card does: its highlight goes. */
  closeSearchResult() {
    this.highlight.clear()
    this.selected = null
  }

  /** A councillor clicked on a commune's card: their card instead, the map where it
   * is (their commune's). */
  openElected(person: string, name: string) {
    this.panel.show(<ElectedCard name={name} person={person} />, () => this.closeSearchResult())
  }

  /** Someone running the company shown, clicked on its card: theirs, the same way. */
  openManager(person: string, name: string) {
    this.panel.show(
      <PersonCard name={name} person={person} openCompany={(found) => this.openCompany(found)} />,
      () => this.closeSearchResult()
    )
  }

  /** A company running the one shown, clicked on its card: its own card, the map
   * flown to its head office, as if picked in the search. */
  openCompany(found: CompanyFound) {
    const [longitude, latitude] = found.geometry.coordinates
    this.map.flyTo({ center: [longitude, latitude], zoom: COMPANY_ZOOM })
    this.selectSearchResult({ latitude, longitude, name: found.name, score: 0, backend: found })
  }
}

interface SearchResultCardProps {
  result: SearchResult
  openCompany: OpenCompany
  openManager: OpenManager
  openElected: OpenPerson
}

/** A picked search result's card: a company's, a person's, a point of interest's, else its name and
 * what it is, with its council when it's a commune or a town. */
function SearchResultCard({ result, openCompany, openManager, openElected }: SearchResultCardProps) {
  const { name, description, backend, longitude, latitude } = result
  if (backend?.company) {
    const { company, subtype } = backend
    return (
      <CompanyCard
        name={name}
        activity={subtype}
        company={company}
        openCompany={openCompany}
        openManager={openManager}
      />
    )
  }
  if (backend?.officer)
    return <PersonCard name={name} person={backend.officer.person} openCompany={openCompany} />
  if (backend?.elected) return <ElectedCard name={name} person={backend.elected.person} />
  if (backend?.details) return <PoiCard name={name} description={description} details={backend.details} />
  return (
    <DetailsCard title={name}>
      {description && <p>{description}</p>}
      {namesACommune(result) && (
        <CouncilSection longitude={longitude} latitude={latitude} openPerson={openElected} />
      )}
    </DetailsCard>
  )
}

/** A commune (by its code or a postcode: web-backend search/communes.py) or a town. */
function namesACommune(result: SearchResult): boolean {
  const backend = result.backend
  if (backend?.kind === 'commune' || backend?.kind === 'postcode') return true
  return backend?.type === 'place' && COMMUNE_PLACES.has(backend.place_type ?? '')
}

interface PoiCardProps {
  name: string
  description: string | undefined
  details: PoiDetails
}

/** A point of interest's card: what it is and where, then its address, opening hours,
 * phone and website (those given; kept offline with the data). */
function PoiCard({ name, description, details }: PoiCardProps) {
  const website = details.website && (
    <a href={webAddress(details.website)} target="_blank" rel="noopener noreferrer">
      {details.website}
    </a>
  )
  const rows: DetailsRow[] = [
    [t('details.poi.what', 'What'), description],
    [t('details.poi.address', 'Address'), details.address],
    [t('details.poi.opening-hours', 'Opening hours'), details.opening_hours],
    [t('details.poi.phone', 'Phone'), details.phone],
    [t('details.poi.website', 'Website'), website]
  ]
  return <DetailsCard title={name} rows={rows} />
}

/** A website as a link: some are given without "https://", and would open on the map's own. */
export function webAddress(given: string): string {
  return /^https?:\/\//i.test(given) ? given : `https://${given}`
}

let details: Details | undefined

const detailsModule: ForkModule = {
  init: (ctx) => {
    const shown = new Details(ctx)
    details = shown
    openResult.answer((result) => shown.showResult(result))
    selectNearLines(ctx.map, ctx.clickRouter)
  },
  popup: {
    open: (feature) => {
      if (!details) return false
      details.open(feature)
      return true
    }
  },
  searchSelected: (result) => details?.selectSearchResult(result)
}

export default detailsModule
