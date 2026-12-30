// Fork: how My layers are put on the map (render.ts says when): each layer's sources
// (its items, its graphics', its measurements'), its map layers added and shown or
// hidden, stacked in the list's order, and what's no longer there removed.
import { GeoJSONSource, LayerSpecification, Map as MapLibreMap } from 'maplibre-gl'
import { shownFloor } from './floors.ts'
import { dotColour } from './scale.ts'
import { UserFeature, UserLayer } from '../model/model.ts'
import { iconName } from './icons.ts'
import { DRAFT, SELECTION } from './render.constants.ts'
import { graphicsSourceId, measureSourceId, sourceId } from './layers.ts'

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

/** A feature as drawn: its properties plus what the map layers need. */
export function drawn(feature: UserFeature, conflict = false): GeoJSON.Feature {
  const p = feature.properties
  return {
    type: 'Feature',
    geometry: feature.geometry,
    properties: {
      ...p,
      copy: undefined,
      // A copied building's floor plan: shown apart (floors.ts), not sent with each drawing.
      floors: undefined,
      // Drawn by the status and note layers (status-layers.ts, note-layers.ts).
      status: undefined,
      about: undefined,
      // Its floor shown: drawn without its fill, the plan under it showing.
      ...(shownFloor(feature.id) !== undefined ? { floor_shown: true } : {}),
      fid: feature.id,
      icon: iconName(p),
      // Its dot when its layer is to scale and zoomed out (scale.ts).
      dot: dotColour(p),
      copy_key: p.copy ? `${p.copy.source}/${p.copy.sourceLayer}` : null,
      // In conflict with someone else's change (ui/conflicts.tsx): marked.
      ...(conflict ? { conflict: true } : {})
    }
  }
}

/** The images the layers' items need that the map doesn't have yet. */
export function missingImages(map: MapLibreMap, layers: Map<string, UserLayer>): string[] {
  const icons = new Set<string>()
  for (const layer of layers.values()) {
    for (const f of layer.features.values()) {
      const icon = iconName(f.properties)
      if (icon && !map.hasImage(icon)) icons.add(icon)
    }
  }
  return [...icons]
}

/** A layer's three sources, its items' set as they are now (`conflicted`: marked). */
export function setLayerSources(map: MapLibreMap, layer: UserLayer, conflicted: Set<string>) {
  const source = sourceId(layer.id)
  const data: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: [...layer.features.values()].map((f) => drawn(f, conflicted.has(f.id)))
  }
  const existing = map.getSource(source) as GeoJSONSource | undefined
  if (existing) existing.setData(data)
  else map.addSource(source, { type: 'geojson', data, promoteId: 'fid' })
  for (const id of [graphicsSourceId(layer.id), measureSourceId(layer.id)])
    if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: EMPTY })
}

/** A layer's map layers on the map (new ones under the selection), shown or hidden:
 * whether any was added. */
export function showMapLayers(map: MapLibreMap, specs: LayerSpecification[], visible: boolean): boolean {
  let added = false
  for (const spec of specs) {
    if (!map.getLayer(spec.id)) {
      map.addLayer(spec, underSelection(map))
      added = true
    }
    map.setLayoutProperty(spec.id, 'visibility', visible ? 'visible' : 'none')
    keepScale(map, spec)
  }
  return added
}

/** Each layer's map layers moved, bottom first, just under the overlays: the list's
 * top layer (first in `order`) on top. */
export function stackInOrder(map: MapLibreMap, order: string[], mapLayersOf: Map<string, string[]>) {
  const under = underSelection(map)
  for (const id of [...order].reverse()) {
    for (const spec of mapLayersOf.get(id) ?? []) map.moveLayer(spec, under)
  }
}

/** What's no longer there removed (deleted layers, copies of a kind no longer in a
 * layer); the selection and drafts kept. */
export function removeLeftovers(map: MapLibreMap, layers: Map<string, UserLayer>, wanted: Set<string>) {
  for (const layer of map.getStyle().layers ?? []) {
    if (isLayersOwn(layer.id) && !wanted.has(layer.id)) map.removeLayer(layer.id)
  }
  const sources = new Set(
    [...layers.keys()].flatMap((l) => [sourceId(l), graphicsSourceId(l), measureSourceId(l)])
  )
  for (const id of Object.keys(map.getStyle().sources ?? {})) {
    if (isLayersOwn(id) && id !== SELECTION && !sources.has(id)) map.removeSource(id)
  }
}

/** Whether a map layer or source is one of My layers' own (not the selection's or a
 * draft's). */
function isLayersOwn(id: string): boolean {
  return id.startsWith('user_') && !id.startsWith(SELECTION) && !id.startsWith(DRAFT)
}

/** The selection's line, under which My layers' map layers go (none before it exists). */
function underSelection(map: MapLibreMap): string | undefined {
  return map.getLayer(`${SELECTION}_line`) ? `${SELECTION}_line` : undefined
}

/** A layer switched to scale or back keeps its map layers: their symbols' size and
 * zooms are set again (the dots' layer comes and goes by itself). */
function keepScale(map: MapLibreMap, spec: LayerSpecification) {
  if (spec.type === 'symbol' && spec.layout?.['icon-size'] !== undefined)
    map.setLayoutProperty(spec.id, 'icon-size', spec.layout['icon-size'])
  map.setLayerZoomRange(spec.id, spec.minzoom ?? 0, spec.maxzoom ?? 24)
}
