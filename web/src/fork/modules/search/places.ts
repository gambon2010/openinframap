// Fork: the search's streets, waters, bridges, tunnels, peaks and passes
// (web-backend search/streets.py) and its communes by code, postcodes and
// neighbourhoods (search/communes.py): what each result says it is, and the map fitted
// to a picked one's extent (a whole street or river, a commune) rather than flown to
// one point.
import type { Map } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import { formatHeight } from '../../services/elevation.ts'
import type { BackendSearchResult } from '../../types.ts'
import { FIT_MAX_ZOOM, FIT_PADDING } from './search.constants.ts'

// The highway values that are paths, not roads (a street's subtype).
const PATHS = new Set(['path', 'footway', 'cycleway', 'bridleway', 'steps', 'track', 'via_ferrata'])

/** Its description ("Street, Molsheim", "Peak · 4102 m", "Commune · INSEE 67482"), or
 * undefined for a result that isn't one of these. */
export function placeDescription(result: BackendSearchResult): string | undefined {
  const what = placeWhat(result)
  if (what === undefined) return undefined
  return [what, result.town].filter(Boolean).join(', ')
}

function placeWhat(result: BackendSearchResult): string | undefined {
  const detail = result.detail ?? ''
  switch (result.kind) {
    case 'street':
      return PATHS.has(result.subtype ?? '')
        ? t('search.kind.path', 'Path')
        : t('search.kind.street', 'Street')
    case 'waterway':
      return waterwayWhat(result.subtype)
    case 'water':
      return t('search.kind.lake', 'Lake')
    case 'bridge':
      return t('search.kind.bridge', 'Bridge')
    case 'tunnel':
      return t('search.kind.tunnel', 'Tunnel')
    case 'peak':
      return withHeight(t('search.kind.peak', 'Peak'), detail)
    case 'pass':
      return withHeight(t('search.kind.pass', 'Pass'), detail)
    case 'commune':
      return t('search.kind.commune', 'Commune · INSEE {{code}}', { code: detail })
    case 'postcode':
      return t('search.kind.postcode', 'Postcode {{code}}', { code: detail })
    case 'neighbourhood':
      return t('search.kind.neighbourhood', 'Neighbourhood')
    case 'address':
      return t('search.kind.address', 'Address')
    case 'nature':
      return natureWhat(result.subtype)
    case 'military_unit':
      return detail
        ? t('search.kind.military-unit-at', 'Army unit · at {{site}}', { site: detail })
        : t('search.kind.military-unit', 'Army unit')
    case 'osm_id':
      return detail.startsWith('Wikidata')
        ? detail
        : t('search.kind.osm-id', 'OpenStreetMap {{element}}', { element: detail })
    case 'road_marker':
      return t('search.kind.road-marker', 'Distance marker')
    case 'motorway_exit':
      return t('search.kind.motorway-exit', 'Motorway exit')
    case 'rail_marker':
      return onLine(t('search.kind.rail-marker', 'Railway kilometre point'), detail)
    case 'level_crossing':
      return onLine(t('search.kind.level-crossing', 'Level crossing'), detail)
    case 'map_sheet':
      return detail
        ? t('search.kind.map-sheet-edition', 'IGN 1:25 000 sheet · {{year}} edition', { year: detail })
        : t('search.kind.map-sheet', 'IGN 1:25 000 sheet')
    default:
      return undefined
  }
}

function waterwayWhat(subtype: string | null | undefined): string {
  if (subtype === 'river') return t('search.kind.river', 'River')
  if (subtype === 'canal') return t('search.kind.canal', 'Canal')
  return t('search.kind.stream', 'Stream')
}

/** "Peak · 4102 m"; the kind alone when the altitude isn't mapped. */
/** A natural feature by its sort (OpenStreetMap's natural value; a forest is a wood). */
function natureWhat(sort: string | undefined): string {
  switch (sort) {
    case 'wood':
      return t('search.kind.forest', 'Forest, wood')
    case 'glacier':
      return t('search.kind.glacier', 'Glacier')
    case 'valley':
      return t('search.kind.valley', 'Valley')
    case 'cliff':
      return t('search.kind.cliff', 'Cliff')
    case 'ridge':
      return t('search.kind.ridge', 'Ridge')
    case 'gorge':
      return t('search.kind.gorge', 'Gorge')
    case 'cave_entrance':
      return t('search.kind.cave', 'Cave')
    case 'spring':
      return t('search.kind.spring', 'Spring')
    default:
      return t('search.kind.nature', 'Natural feature')
  }
}

/** A railway point's kind and its line's name or code ("Level crossing · LGV Est"). */
function onLine(what: string, line: string): string {
  return line ? `${what} · ${line}` : what
}

function withHeight(what: string, altitude: string): string {
  return altitude ? `${what} · ${formatHeight(Number(altitude))}` : what
}

/** A picked result with an extent: the map fitted to it (after upstream's flight to
 * its point, which this replaces). */
export function fitExtent(result: BackendSearchResult | undefined, map: Map) {
  const extent = result?.extent
  if (!extent) return
  const [west, south, east, north] = extent
  map.fitBounds(
    [
      [west, south],
      [east, north]
    ],
    { padding: FIT_PADDING, maxZoom: FIT_MAX_ZOOM }
  )
}
