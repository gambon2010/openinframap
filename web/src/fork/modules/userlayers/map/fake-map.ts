// A fake map and renderer for the tests of My layers' tools (tools.test.ts,
// tools-copy.test.ts). Pixels: 1000 a degree, y down.
import { vi } from 'vitest'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { OIM_TILES } from '../../../config.ts'

type Handler = (e: unknown) => void

export class FakeMap {
  handlers = new globalThis.Map<string, Handler[]>()
  container = document.createElement('div')
  canvas = document.createElement('canvas')
  layers = new Set<string>()
  dragPan = { enable: vi.fn(), disable: vi.fn() }
  /** The style's sources: the infrastructure's from the tile server, the background map. */
  getStyle() {
    return {
      sources: {
        power: { type: 'vector', tiles: [`${OIM_TILES}/power/{z}/{x}/{y}.pbf`] },
        basemap: { type: 'vector', tiles: ['/background/{z}/{x}/{y}.mvt'] }
      }
    }
  }
  /** What queryRenderedFeatures finds, by the layers asked for ('' = any). */
  found: (layers: string[] | undefined) => Partial<MapGeoJSONFeature>[] = () => []

  on(type: string, handler: Handler) {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), handler])
  }
  emit(type: string, e: unknown) {
    for (const h of this.handlers.get(type) ?? []) h(e)
  }
  getContainer() {
    return this.container
  }
  getCanvas() {
    return this.canvas
  }
  getLayer(id: string) {
    return this.layers.has(id) ? { id } : undefined
  }
  project([lng, lat]: [number, number]) {
    return { x: lng * 1000, y: -lat * 1000 }
  }
  queryRenderedFeatures(_box: unknown, options?: { layers?: string[] }) {
    return this.found(options?.layers)
  }
  /** What querySourceFeatures finds (a building's pieces, one per tile). */
  pieces: Partial<MapGeoJSONFeature>[] = []
  querySourceFeatures() {
    return this.pieces
  }
}

export function fakeRenderer() {
  return {
    drafts: {
      draft: vi.fn(),
      graphicDraft: vi.fn(),
      ghost: vi.fn(async () => {}),
      measureDraft: vi.fn()
    },
    preview: vi.fn(),
    select: vi.fn(),
    selectAll: vi.fn(),
    featureLayerIds: () => ['user_items'],
    frames: { box: () => ({ right: 10, bottom: 10, left: -10, top: -10 }) }
  }
}

/** A mouse event at a place (lng, lat), its pixel there. */
export function at(lng: number, lat: number, shiftKey = false) {
  return {
    lngLat: { lng, lat },
    point: { x: lng * 1000, y: -lat * 1000 },
    originalEvent: { shiftKey },
    preventDefault: vi.fn()
  }
}
