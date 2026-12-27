// Fork: clicks on the directory's results: a circle zooms in on what it stands for, a dot
// opens its result's card, a dot of several at one place lists them.
import type { LngLatLike, Map, MapGeoJSONFeature, MapMouseEvent } from 'maplibre-gl'
import { mapMode } from '../../services/map-mode.ts'
import { openResult } from '../../services/requests.ts'
import { type FoundResult, askPage } from './backend.ts'
import { CLICKED_LAYERS } from './layers.ts'
import type { Directory } from './state.ts'

/** How much closer a click on a circle goes: its results spread over the map. */
const ZOOM_IN = 3

function foundAt(map: Map, point: MapMouseEvent['point']): MapGeoJSONFeature | undefined {
  const layers = CLICKED_LAYERS.filter((id) => map.getLayer(id))
  return layers.length ? map.queryRenderedFeatures(point, { layers })[0] : undefined
}

export function openFound({ name, subtype, geometry, ...found }: FoundResult) {
  const [longitude, latitude] = geometry.coordinates
  const backend = { ...found, subtype }
  openResult.ask({ latitude, longitude, name, description: subtype, score: 0, backend })
}

/** Follows the clicks on the results, which are not then the map's own features'. */
export function followClicks(map: Map, directory: Directory, openPanel: () => void) {
  mapMode.claimClicks((e) => foundAt(map, e.point) !== undefined)
  map.on('click', (e) => {
    const clicked = mapMode.current ? undefined : foundAt(map, e.point)
    if (!clicked || clicked.geometry.type !== 'Point') return
    const { id, place } = clicked.properties as { id?: string; place?: string }
    if (id) void openOne(directory, id)
    else if (place) {
      directory.show({ place })
      openPanel()
    } else {
      map.easeTo({ center: clicked.geometry.coordinates as LngLatLike, zoom: map.getZoom() + ZOOM_IN })
    }
  })
  for (const layer of CLICKED_LAYERS) {
    map.on('mouseenter', layer, () => pointer(map, 'pointer'))
    map.on('mouseleave', layer, () => pointer(map, ''))
  }
}

/** The pointer over a result; a tool in use keeps its own. */
function pointer(map: Map, cursor: string) {
  if (!mapMode.current) map.getCanvas().style.cursor = cursor
}

async function openOne(directory: Directory, id: string) {
  const filters = directory.found?.filters
  if (!filters) return
  // Out of reach: nothing opens, as nothing can be said of it.
  const page = await askPage(filters, { only: id }).catch(() => null)
  if (page?.results.length) openFound(page.results[0])
}
