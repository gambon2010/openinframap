// Fork: what a fork module can add to the map. Upstream files call the hooks in
// fork/index.ts, which gather these from every module, so adding a layer means
// adding a module here rather than editing upstream files. See docs/FORK_CHANGES.md.
import type { ReactNode } from 'react'
import { Map, MapGeoJSONFeature, SourceSpecification } from 'maplibre-gl'
import { LayerSwitcher, LayerGroup } from '@russss/maplibregl-layer-switcher'
import type InfoPopup from '../popup/infopopup.ts'
import type { CircuitInspector } from '../circuit/circuitinspector.ts'
import { ClickRouter } from '../click-router.ts'
import { LayerSpecificationWithZIndex } from '../style/types.ts'
import type OIMSearch from '../search/search.ts'
import type { SearchResult, ISearchProvider } from '../search/search.ts'
import type { HideSpec } from './ui/key/feature-hider.ts'
import type { Geometry } from 'geojson'

/** Handed to modules once the map and its controls exist (before clicks are routed). */
export interface ForkContext {
  map: Map
  layerSwitcher: LayerSwitcher
  clickRouter: ClickRouter
  /** All data layers of the style, upstream's and the fork's (style.ts getPrimaryLayers). */
  primaryLayers: () => LayerSpecificationWithZIndex[]
  /** Upstream's feature details (popupHtml builds them). */
  infoPopup: InfoPopup
  circuitInspector: CircuitInspector
}

/** A key row: label, swatch and what unticking it hides (none: no checkbox);
 * `hiddenAtFirst`: unticked until the user ticks it. */
export type KeyRow = [label: string, swatch: ReactNode, hide?: HideSpec, options?: { hiddenAtFirst: true }]

export interface KeySection {
  title: string
  rows: KeyRow[]
  /** Add the rows to the end of an existing section (its title) instead. */
  appendTo?: string
  /** A tick box over its rows that narrows what they show (open now). */
  filter?: ReactNode
  /** Rows of that section the new ones replace (their labels). */
  replaces?: string[]
}

/** A search result from the backend, as search/openinframap.ts receives it. */
export interface BackendSearchResult {
  type: string
  id?: number
  place_type?: string
  kind?: string
  subtype?: string
  source?: string
  town?: string
  /** Who runs it (an infrastructure feature, a radio site). */
  operator?: string | null
  country?: string
  /** A kind near a place (web-backend search/nearby.py): how far from the place asked for. */
  distance?: { metres: number; from: string }
  /** A point of interest's (kind "poi"): what its card shows. */
  details?: PoiDetails
  /** A company's establishment's (kind "company", web-backend search/companies.py). */
  company?: CompanyDetails
  /** Someone running companies (kind "officer", web-backend directory/people_pages.py). */
  officer?: ManagerDetails
  /** An elected official (kind "elected", the same). */
  elected?: ElectedDetails
  /** A peak's or pass's altitude (metres, as mapped), a commune's INSEE code, a postcode,
   * a neighbourhood's code (web-backend search/streets.py, communes.py). */
  detail?: string | null
  /** A street's, river's or commune's [west, south, east, north]: the map fits it. */
  extent?: [number, number, number, number] | null
  /** An IGN sheet's outline (web-backend search/sheets.py): highlighted when picked. */
  outline?: Geometry
}

/** A point of interest's card (web-backend poi_card.py), and its tile's fields; each only when
 * given, as OpenStreetMap writes it. */
export interface PoiDetails {
  building?: string
  /** Its floors, as written ("0", "1;2"). */
  floor?: string
  address?: string
  opening_hours?: string
  /** When the hours were last checked ("2025-03-04"). */
  hours_checked?: string
  /** The French département it's in ("67"). */
  department?: string
  phone?: string
  website?: string
  cuisine?: string
  takeaway?: string
  delivery?: string
  outdoor_seating?: string
  wheelchair?: string
  internet_access?: string
  cash?: string
  cards?: string
}

/** A company's establishment's card (INSEE's SIRENE); each only when known. */
export interface CompanyDetails {
  /** 14 digits: its company's SIREN (9) and its own number (5). */
  siret: string
  /** Its company's name, when the establishment has a name of its own. */
  legal_name: string | null
  /** NAF rév. 2 code ("56.10A"); its label is the result's subtype. */
  activity: string | null
  address: string | null
  /** ISO dates ("2012-03-01"). */
  opened: string | null
  closed: string | null
  head_office: boolean
  /** INSEE only knows its town: placed at random in it. */
  rough: boolean
  /** INSEE's workforce band ("00", "01", "11"...). */
  workforce: string | null
}

/** Someone running companies (INPI's register). */
export interface ManagerDetails {
  /** Their number, as text: JavaScript's numbers can't hold it. */
  person: string
  /** Month and year ("1964-03"). */
  born: string | null
  /** All of them; `companies` can have only the first. */
  companies_count: number
  companies: RunCompany[]
}

/** A company someone runs: what they are in it ("Gérant"), its head office as the search
 * finds it. */
export interface RunCompany {
  role: string | null
  head_office: BackendSearchResult & { name: string; geometry: { coordinates: number[] } }
}

/** An elected official (the Interior's register): what they're elected to. */
export interface ElectedDetails {
  person: string
  /** The register's file (core/elected.ts). */
  kind: string
  area: string | null
  /** The year. */
  born: string | null
}

export interface ForkModule {
  /** Map sources, added to the style's (style.ts). */
  sources?: () => Record<string, SourceSpecification>
  /** Map layers, added to the data layers (style.ts getPrimaryLayers). */
  layers?: () => LayerSpecificationWithZIndex[]
  /** Of its layers, those only read, never clicked (labels): a click on one opens
   * what's under it. */
  labelLayers?: () => string[]
  /** Layer switcher groups, before upstream's Validation group. */
  switcherGroups?: () => LayerGroup[]
  /** Runs once the map exists. */
  init?: (ctx: ForkContext) => void
  /** Key sections (key/key.ts). */
  key?: () => Promise<KeySection[]>
  popup?: {
    /** Properties never listed in the popup. */
    hiddenKeys?: string[]
    /** A table row (<tr>) for a property; undefined = upstream's rendering. */
    renderKey?: (key: string, value: unknown) => ReactNode | undefined
    /** The title when the feature has no name; undefined = upstream's. */
    title?: (feature: MapGeoJSONFeature) => string | undefined
    /** A card of its own for a feature (ui/details.tsx DetailsCard); undefined =
     * upstream's details. */
    card?: (feature: MapGeoJSONFeature) => ReactNode | undefined
    /** Show a clicked feature's details instead of upstream's popup; true = shown. */
    open?: (feature: MapGeoJSONFeature) => boolean
  }
  /** The description under a search result's name; undefined = upstream's. */
  searchDescription?: (result: BackendSearchResult) => string | undefined
  /** A search result was picked. */
  searchSelected?: (result: SearchResult, ctx: ForkContext) => void
  /** More search providers (search/search.ts), besides upstream's coordinates and the backend. */
  searchProviders?: (language: string) => ISearchProvider[]
  /** What the backend's search is also told (search/openinframap.ts). */
  searchParams?: (ctx: ForkContext) => Record<string, string>
  /** The search box got the focus (search/search.ts): its recent searches shown, the
   * box kept to search again. */
  searchFocused?: (search: OIMSearch) => void
  /** Its keyboard shortcuts, for the list ? shows (ui/shortcuts.tsx). */
  shortcuts?: () => Shortcut[]
}

/** A keyboard shortcut: the keys, what they do, the group it's listed under. */
export interface Shortcut {
  keys: string
  does: string
  group: string
}
