// Fork: the hooks upstream files call. Each gathers what the fork modules add, so
// upstream files keep one-line changes and new layers only need a new module in
// MODULES. Upstream imports only this file, types.ts and config.ts. See
// docs/FORK_CHANGES.md ("Fork structure").
import { generalShortcuts, listShortcutsOnKey } from './ui/shortcuts.ts'
import i18next from 'i18next'
import { Map, MapGeoJSONFeature, MapOptions, SourceSpecification } from 'maplibre-gl'
import { LayerGroup } from '@russss/maplibregl-layer-switcher'
import { LayerSpecificationWithZIndex } from '../style/types.ts'
import type OIMSearch from '../search/search.ts'
import type { SearchResult, ISearchProvider } from '../search/search.ts'
import { BackendSearchResult, ForkContext, ForkModule } from './types.ts'
import { extendKey } from './ui/key/toggles.ts'
import { leftColumn } from './ui/left-column.ts'
import { mapMode } from './services/map-mode.ts'
import { tooltips } from './ui/tooltip.ts'
import extra from './modules/extra/index.ts'
import sites from './modules/sites/index.ts'
import search, { withDistance } from './modules/search/index.ts'
import layout from './modules/layout/index.ts'
import mapSources from './modules/map-sources/index.ts'
import userlayers from './modules/userlayers/index.ts'
import details from './modules/details/index.ts'
import grid from './modules/grid/index.ts'
import satellite from './modules/satellite/index.ts'
import roads from './modules/roads/index.ts'
import background from './modules/background/index.ts'
import buildings from './modules/buildings/index.ts'
import indoor from './modules/indoor/index.ts'
import account from './modules/account/index.ts'
import coordinates from './modules/coordinates/index.ts'
import debug from './modules/debug/index.ts'
import handovers from './modules/handovers/index.ts'
import print from './modules/print/index.ts'
import view3d from './modules/view3d/index.ts'
import terrain from './modules/terrain/index.ts'
import translations from './locales/en.json'
import './fork.css'

const MODULES: ForkModule[] = [
  satellite,
  roads,
  background,
  buildings,
  indoor,
  terrain,
  mapSources,
  extra,
  sites,
  // Before search: its search results' descriptions come first.
  search,
  details,
  grid,
  coordinates,
  layout,
  userlayers,
  // After layout: their header links go after Settings.
  view3d,
  print,
  account,
  debug,
  // Last: every module's layers are in the style.
  handovers
]

let context: ForkContext | undefined

/** English strings for the fork, added to upstream's (index.ts, after i18next starts). */
export function addForkTranslations() {
  i18next.addResourceBundle('en', 'translation', translations, true, true)
}

/** style.ts: sources. */
/** The fork's options for the map: tiles past their source's last zoom (the background
 * map's 15) enlarged, not cut into smaller tiles: MapLibre 6 cuts them by default
 * (zoomLevelsToOverscale: 4) and the cut tiles lost the point layers (building
 * numbers, places, points of interest), so their labels vanished from zoom 16. */
export function forkMapOptions(): Partial<MapOptions> {
  return { zoomLevelsToOverscale: undefined }
}

export function forkSources(): Record<string, SourceSpecification> {
  return Object.assign({}, ...MODULES.map((m) => m.sources?.() ?? {}))
}

/** style.ts getPrimaryLayers: data layers. */
export function forkLayers(): LayerSpecificationWithZIndex[] {
  return MODULES.flatMap((m) => m.layers?.() ?? [])
}

/** openinframap.ts: layer switcher groups. */
export function forkSwitcherGroups(): LayerGroup[] {
  return mergeGroups(MODULES.flatMap((m) => m.switcherGroups?.() ?? []))
}

/** Groups of the same title (from several modules: the critical sites and ICPE)
 * are one, where the first was, with their entries in module order. */
function mergeGroups(groups: LayerGroup[]): LayerGroup[] {
  const out: LayerGroup[] = []
  for (const group of groups) {
    const same = out.find((g) => g.title === group.title)
    if (same) same.layers.push(...group.layers)
    else out.push(group)
  }
  return out
}

/** openinframap.ts: once the map and its controls exist, before clicks are routed. */
export function forkInit(ctx: ForkContext) {
  context = ctx
  // The left column and its details panel, before the modules that use them.
  leftColumn.attach(ctx.map)
  // Who has the map (measuring, drawing), before the modules that take it.
  mapMode.install(ctx.map, ctx.clickRouter)
  // One tooltip for every title on the page.
  tooltips.install()
  document.addEventListener('keydown', (e) =>
    listShortcutsOnKey(e, () => [...generalShortcuts(), ...MODULES.flatMap((m) => m.shortcuts?.() ?? [])])
  )
  leaveLabelsUnclicked(ctx.clickRouter)
  for (const m of MODULES) m.init?.(ctx)
}

/** The modules' label layers out of the click router (all data layers are in it,
 * openinframap.ts): before it starts listening (register). */
function leaveLabelsUnclicked(clickRouter: ForkContext['clickRouter']) {
  // Upstream's router keeps its handlers private: the one field used here.
  const router = clickRouter as unknown as { handlers: Record<string, unknown> }
  for (const id of MODULES.flatMap((m) => m.labelLayers?.() ?? [])) delete router.handlers[id]
}

/** key/key.ts: once upstream's sections are in the pane. */
export async function forkKey(map: Map, container: HTMLElement, pane: HTMLElement) {
  const sections = (await Promise.all(MODULES.map((m) => m.key?.() ?? []))).flat()
  await extendKey(map, container, pane, sections)
}

function first<T>(fn: (m: ForkModule) => T | undefined): T | undefined {
  for (const m of MODULES) {
    const value = fn(m)
    if (value !== undefined) return value
  }
  return undefined
}

/** popup/infopopup.ts. */
export const forkPopup = {
  hiddenKeys: (): string[] => MODULES.flatMap((m) => m.popup?.hiddenKeys ?? []),
  renderKey: (key: string, value: unknown) => first((m) => m.popup?.renderKey?.(key, value)),
  title: (feature: MapGeoJSONFeature) => first((m) => m.popup?.title?.(feature)),
  html: (feature: MapGeoJSONFeature) => first((m) => m.popup?.html?.(feature)),
  open: (feature: MapGeoJSONFeature): boolean => first((m) => m.popup?.open?.(feature) || undefined) ?? false
}

/** search/openinframap.ts: the description of a backend result. */
export function forkSearchDescription(result: BackendSearchResult): string | undefined {
  return withDistance(
    first((m) => m.searchDescription?.(result)),
    result
  )
}

/** search/openinframap.ts: what the backend's search is also told: where the map is
 * ("near": lon,lat), so a building number found in several places ("WIS-47") comes
 * from the nearest first; and the modules' (the search's settings, the map's bounds). */
export function forkSearchParams(): Record<string, string> {
  if (!context) return {}
  const centre = context.map.getCenter()
  const near = { near: `${centre.lng.toFixed(4)},${centre.lat.toFixed(4)}` }
  const ctx = context
  return Object.assign(near, ...MODULES.map((m) => m.searchParams?.(ctx) ?? {}))
}

/** search/search.ts: the search box got the focus (the search module shows its recent
 * searches). */
export function forkSearchFocused(search: OIMSearch) {
  for (const m of MODULES) m.searchFocused?.(search)
}

/** search/search.ts: a result was picked. */
export function forkSearchSelected(result: SearchResult) {
  if (!context) return
  for (const m of MODULES) m.searchSelected?.(result, context)
}

/** search/search.ts: the modules' search providers (Photon, grid references...). */
export function forkSearchProviders(language: string): ISearchProvider[] {
  return MODULES.flatMap((m) => m.searchProviders?.(language) ?? [])
}

/** search/search.ts: merging results found twice. */
export { dropDuplicates } from './modules/search/index.ts'
export { foundByProviders, searchFailedText } from './modules/search/unfinished.ts'
