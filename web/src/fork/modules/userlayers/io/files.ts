// Fork: My layers' Import and Export (formats.ts): choosing a file, downloading one.
import { askToConfirm, tell } from '../../../ui/ask.tsx'
import { Map as MapLibreMap } from 'maplibre-gl'
import { t } from '../../../core/i18n.ts'
import { UserLayer } from '../model/model.ts'
import type { Store } from '../state/store.ts'
import { EXTENSIONS, Format, MIME, exportLayers, readFile } from './formats.ts'
import { zoomToItems } from '../map/zoom.ts'

const LAYER_FILES = '.geojson,.json,.kml,.gpx,application/geo+json,application/vnd.google-earth.kml+xml'

// Above this, ask first: the list and the map get slow.
const MANY = 5000

/** Download layers as a file, named after the layer (or "My layers"). */
export function download(layers: UserLayer[], format: Format) {
  const title = layers.length === 1 ? layers[0].name : t('userlayers.title', 'My layers')
  const blob = new Blob([exportLayers(layers, format, title)], { type: MIME[format] })
  downloadBlob(blob, `${title}.${EXTENSIONS[format]}`)
}

/** Download a file of that name (without what a name can't have). */
export function downloadBlob(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name.replace(/[\\/:*?"<>|]+/g, '_')
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** The browser's own window to choose a file; null when closed without one.
 * `accept`: the types offered. */
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.oncancel = () => resolve(null)
    input.click()
  })
}

/** Choose a GeoJSON, KML or GPX file: a new layer with its items, the map moved to it. */
export async function importFile(store: Store, map: MapLibreMap) {
  const file = await pickFile(LAYER_FILES)
  if (!file) return
  let items
  try {
    items = readFile(file.name, await file.text())
  } catch (e) {
    void tell(
      t('userlayers.import-failed', "This file can't be read ({{error}}). GeoJSON, KML and GPX files can.", {
        error: (e as Error).message
      })
    )
    return
  }
  if (!items.length) {
    void tell(t('userlayers.import-empty', 'There is nothing to put on the map in this file.'))
    return
  }
  if (
    items.length > MANY &&
    !(await askToConfirm(
      t('userlayers.import', 'Import'),
      t('userlayers.import-many', 'This file has {{count}} items: the map may get slow. Import them?', {
        count: items.length
      }),
      t('userlayers.import', 'Import')
    ))
  )
    return
  // Show what came in.
  const layer = store.layers.get(store.importLayer(file.name.replace(/\.[^.]+$/, ''), items))
  if (layer) zoomToItems(map, [...layer.features.values()])
}
