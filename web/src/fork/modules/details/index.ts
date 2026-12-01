// Fork: a clicked map feature's details in the left details panel (instead of
// upstream's popup), with the feature highlighted; a second click on it closes
// them, a click on nothing closes them (deselect.ts), and a click near a line
// selects it (near-click.ts). Search results open
// the same way. Other modules add to the details with
// addDetailsExtra (ui/details.ts), e.g. the grid's "Route from here". A circuit
// opened from them shows below them (circuit.ts).
import { Map, MapGeoJSONFeature } from 'maplibre-gl'
import { el } from 'redom'
import { t } from '../../core/i18n.ts'
import { ForkContext, ForkModule, type PoiDetails } from '../../types.ts'
import type { SearchResult } from '../../../search/search.ts'
import type InfoPopup from '../../../popup/infopopup.ts'
import { DetailsPanel, detailsCard, detailsExtras } from '../../ui/details.ts'
import { FeatureHighlight } from '../../ui/highlight.ts'
import { leftColumn } from '../../ui/left-column.ts'
import { nothingClickableAt, selectNearLines } from './near-click.ts'
import { mapMode } from '../../services/map-mode.ts'
import { menuJustDismissed } from '../../ui/context-menu.ts'
import { deselectOnEmptyClicks } from './deselect.ts'
import { circuitBelowDetails } from './circuit.ts'
import { companyCard } from './company.ts'

class Details {
  map: Map
  infoPopup: InfoPopup
  panel: DetailsPanel
  highlight: FeatureHighlight
  // The feature whose details are shown (source + osm_id), to deselect it on a second click.
  selected: string | null = null

  constructor(ctx: ForkContext) {
    this.map = ctx.map
    this.infoPopup = ctx.infoPopup
    this.panel = leftColumn.details
    this.highlight = leftColumn.highlight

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
    const content = await this.infoPopup.popupHtml(feature)
    const highlight = this.highlight
    // Show the panel first: replacing the previous details runs their close
    // callback, which clears the previous highlight.
    this.panel.show(content, () => {
      highlight.clear()
      this.selected = null
    })
    this.selected = key
    highlight.showFeature(feature)
    for (const extra of detailsExtras()) extra(feature, content)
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
    let done = false
    const open = () => {
      if (done) return
      done = true
      const feature = found()
      if (feature) {
        void this.show(feature)
        return
      }
      this.panel.show(searchResultCard(result), () => {
        this.highlight.clear()
        this.selected = null
      })
      this.selected = null
      if (backend?.outline) this.highlight.showShape(backend.outline)
      else this.highlight.showPoint(result.longitude, result.latitude)
    }
    // After the flight, once the tiles there have loaded (or after a few seconds).
    this.map.once('moveend', () => this.map.once('idle', open))
    setTimeout(open, 6000)
  }
}

/** A point of interest's card: what it is and where, then its address, opening hours,
 * phone and website (those given; kept offline with the data). */
/** A picked search result's card: a company's, a point of interest's, else its name
 * and what it is. */
function searchResultCard(result: SearchResult): HTMLElement {
  const backend = result.backend
  if (backend?.company) return companyCard(result.name, backend.subtype, backend.company)
  if (backend?.details) return poiCard(result.name, result.description, backend.details)
  return el(
    'div.oim-popup-content',
    el('div.oim-popup-header', el('h3', result.name)),
    ...(result.description ? [el('p', result.description)] : [])
  )
}

function poiCard(name: string, description: string | undefined, details: PoiDetails): HTMLElement {
  const website = details.website
    ? el('a', details.website, { href: details.website, target: '_blank', rel: 'noopener' })
    : undefined
  return detailsCard(name, [
    [t('details.poi.what', 'What'), description],
    [t('details.poi.address', 'Address'), details.address],
    [t('details.poi.opening-hours', 'Opening hours'), details.opening_hours],
    [t('details.poi.phone', 'Phone'), details.phone],
    [t('details.poi.website', 'Website'), website]
  ])
}

let details: Details | undefined

const detailsModule: ForkModule = {
  init: (ctx) => {
    details = new Details(ctx)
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
