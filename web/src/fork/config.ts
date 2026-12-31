// The app is opened through the gate (gate/nginx.conf, http://<this computer>:8800),
// which checks the login on every request: the local services in web/.env
// (Tegola, the backend, the background map, on localhost) are reached through it,
// at the page's own address. Other addresses are left as they are.
const THROUGH_GATE: [RegExp, string][] = [
  [/^https?:\/\/(localhost|127\.0\.0\.1):7800/, '/tegola'],
  [/^https?:\/\/(localhost|127\.0\.0\.1):8001/, '']
]

/** A local service's address as reached through the gate, from this page. */
export function throughGate(url: string, origin = globalThis.location?.origin): string {
  if (!origin) return url
  for (const [service, path] of THROUGH_GATE) {
    if (service.test(url)) return url.replace(service, origin + path)
  }
  return url
}

// The local backend (no online fallback: everything comes from this computer).
const LOCAL_BACKEND = import.meta.env.VITE_BACKEND_BASE_URL || 'http://localhost:8001'

// Basemap (roads, buildings, water, labels) vector tiles in the Protomaps
// schema: the background maps downloaded into data/map/offline-maps/, served together by
// the backend (/background; web-backend/src/fork/background/). Only local tiles:
// where none was downloaded the background is empty. VITE_BASEMAP_URL can point
// at another Protomaps-schema server; the "Map sources" panel can override it
// for the current browser tab.
export const DEFAULT_BASEMAP_URL = `${LOCAL_BACKEND}/background/{z}/{x}/{y}.mvt`
export const CONFIGURED_BASEMAP_URL: string = throughGate(
  import.meta.env.VITE_BASEMAP_URL || DEFAULT_BASEMAP_URL
)

export const BASEMAP_SESSION_KEY = 'oim-basemap-url'

// Optional Photon geocoder (https://github.com/komoot/photon) for searching
// addresses and places beyond the local database, e.g. http://localhost:2322.
// Empty = not used. Setting up Photon isn't handled by the scripts.
export const CONFIGURED_PHOTON_URL: string = import.meta.env.VITE_PHOTON_URL || ''
export const PHOTON_SESSION_KEY = 'oim-photon-url'

// The Kiwix server the wiki files kept on this computer are shown by (services/wiki.ts):
// links to their pages open there. Empty = online.
export const DEFAULT_WIKI_URL = 'http://127.0.0.1:8094'
export const CONFIGURED_WIKI_URL: string = import.meta.env.VITE_WIKI_URL ?? DEFAULT_WIKI_URL
export const WIKI_SESSION_KEY = 'oim-wiki-url'

// Where an AI program reaches the map (modules/account/programs.tsx): the backend's own port,
// on this computer only; and by the name a container (Open WebUI's) knows this computer by.
export const AI_ACCESS_URL = 'http://127.0.0.1:8001/mcp'
export const AI_ACCESS_URL_IN_CONTAINERS = 'http://host.containers.internal:8001/mcp'

// Per-tab overrides from the Map sources panel. Session storage lasts until the
// tab is closed. It can be unavailable (privacy settings), so every access is
// guarded. A null value means "no override".
export function getSessionUrl(key: string): string | null {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

export function setSessionUrl(key: string, url: string | null) {
  try {
    if (url === null) {
      sessionStorage.removeItem(key)
    } else {
      sessionStorage.setItem(key, url)
    }
  } catch {
    // Not persisted; the change still applies until the page is reloaded.
  }
}

export const BASEMAP_URL: string = throughGate(getSessionUrl(BASEMAP_SESSION_KEY) || CONFIGURED_BASEMAP_URL)

/** The Photon URL in use right now ('' = none); read on every search so changes apply live. */
export function getPhotonUrl(): string {
  return getSessionUrl(PHOTON_SESSION_KEY) ?? CONFIGURED_PHOTON_URL
}

/** The Kiwix server in use right now ('' = none). */
export function getWikiUrl(): string {
  return getSessionUrl(WIKI_SESSION_KEY) ?? CONFIGURED_WIKI_URL
}

export const BACKEND_BASE_URL: string = throughGate(LOCAL_BACKEND)

// The terrain's elevation tiles (hill shading, the 3D relief): every area's
// <area>.terrain.pmtiles in data/map/offline-maps/, served together by the backend
// (web-backend/src/fork/terrain/). Only local: none downloaded, no relief.
export const TERRAIN_URL = `${BACKEND_BASE_URL}/terrain/{z}/{x}/{y}.webp`
// Contour lines the backend makes from it (vector tiles).
export const CONTOURS_URL = `${BACKEND_BASE_URL}/terrain/contours/{z}/{x}/{y}.mvt`
// The satellite imagery the map shows: the list the scripts write, and the files'
// tiles (the backend's /imagery and /satellite, web-backend/src/fork/imagery.py).
export const IMAGERY_LIST_URL = `${BACKEND_BASE_URL}/imagery`
export const IMAGERY_URL = `${BACKEND_BASE_URL}/satellite`
// The ground's height at a point (?lon=&lat=), for the coordinates box.
export const ELEVATION_URL = `${BACKEND_BASE_URL}/terrain/elevation`
// The line of sight between two points (?from=lon,lat&to=lon,lat&observer=&target=).
export const SIGHT_URL = `${BACKEND_BASE_URL}/terrain/sight`

/** How far radios are heard, and the signal between two points. */
export const RADIO_URL = `${BACKEND_BASE_URL}/radio`

/** Agence ORE's lines and pipes (web-backend extra_lines.py: their tile file). */
export const EXTRA_LINES_TILES = `${BACKEND_BASE_URL}/extra/lines/{z}/{x}/{y}.mvt`

// Full URL prefix for OIM infrastructure tile layers (power, petroleum, etc.):
// the local Tegola (VITE_TEGOLA_URL, at /maps/*), through the gate. No online
// fallback: the map only shows local tiles.
export const OIM_TILES = `${throughGate(import.meta.env.VITE_TEGOLA_URL || 'http://localhost:7800')}/maps`
/** The credit of what those tiles draw from OpenStreetMap. */
export const OIM_ATTRIBUTION =
  '<a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, <a href="https://openinframap.org/copyright">Open Infrastructure Map</a>'
