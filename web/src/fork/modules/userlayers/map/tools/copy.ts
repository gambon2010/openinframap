// Fork: My layers' map tools (tools.ts): copying the map feature under a click (a
// line, a substation, a site...) into the active layer, with its full geometry from
// the backend; once per layer. A building (the Buildings layer, switched on) is
// copied as a building item: its outline, joined from the tiles it's cut into, and
// its floor plan when it has one (kept with it: map/floors.ts shows it).
import type { MapGeoJSONFeature, MapMouseEvent } from 'maplibre-gl'
import { t } from '../../../../core/i18n.ts'
import { BACKEND_BASE_URL } from '../../../../config.ts'
import { buildingId, buildingNames, copiedBuildingName, isBuildingLayer } from '../../../../core/buildings.ts'
import { canCopy, tileNumber, wholeShape } from '../map-feature.ts'
import { withNewColour } from '../new-colour.ts'
import type { CopiedFloors, FeatureProps } from '../../model/model.ts'
import type { ToolsContext } from '../tools.types.ts'
import type { ScreenBox } from './drag-box.ts'

export async function copyAt(c: ToolsContext, e: MapMouseEvent) {
  // The topmost map feature under the click.
  const f = mapFeaturesIn(c, [
    [e.point.x - 4, e.point.y - 4],
    [e.point.x + 4, e.point.y + 4]
  ])[0]
  if (!f) {
    c.message = t(
      'userlayers.copy.nothing-buildings',
      'Nothing to copy there: click a line, a substation, a site... (buildings: switch on Buildings, zoom 12 or closer)'
    )
    c.notify()
    return
  }
  await copyFeature(c, f)
}

/** The map features that can be copied in a box on the screen, the topmost first:
 * infrastructure (the tile server's: power, telecoms, water, oil and gas, sites, extra
 * data) and buildings. Not the background map's roads, contours or the like: a copy of
 * them couldn't be renamed or changed on the map, so it would bring nothing. */
export function mapFeaturesIn(c: ToolsContext, box: ScreenBox): MapGeoJSONFeature[] {
  const order = new globalThis.Map(c.primaryLayers().map((l) => [l.id, l.zorder]))
  return c.map
    .queryRenderedFeatures(box)
    .filter((f) => order.has(f.layer.id) && f.sourceLayer && !f.layer.id.startsWith('user_'))
    .filter((f) => canCopy(c.map, f))
    .sort((a, b) => (order.get(b.layer.id) ?? 0) - (order.get(a.layer.id) ?? 0))
}

/** Everything in the box copied, each once; the message says how many. */
export async function copyAllIn(c: ToolsContext, box: ScreenBox) {
  let copied = 0
  // One after the other: each checks what's already in the layer (a building cut into
  // pieces by its tiles comes once).
  for (const feature of mapFeaturesIn(c, box)) if ((await copyFeature(c, feature)) === 'copied') copied++
  c.message = t(
    'userlayers.copy.box-done',
    'Copied {{count}} (any already in the layer left as they were).',
    { count: copied }
  )
  c.notify()
}

type Copied = 'copied' | 'already'

/** The copy under way: one at a time, as each looks at what's already in the layer (the
 * second click of a double-click would copy it again). */
let underWay: Promise<unknown> = Promise.resolve()

/** A map feature (a line, a substation, a building...) into the active layer, once:
 * from a click with the copy tool, or in the box Shift + drag draws (drag-box.ts). */
export function copyFeature(c: ToolsContext, f: MapGeoJSONFeature): Promise<Copied> {
  const copy = underWay.then(() => copyOnce(c, f))
  // One that failed doesn't stop the next (its caller is told).
  underWay = copy.catch(() => undefined)
  return copy
}

async function copyOnce(c: ToolsContext, f: MapGeoJSONFeature): Promise<Copied> {
  if (isBuildingLayer(f.layer.id)) return copyBuilding(c, f)
  const id = tileNumber(f)
  const layerId = c.activeLayer()
  const key = `${f.source}/${f.sourceLayer}`
  const layer = c.store.layers.get(layerId)!
  for (const existing of layer.features.values()) {
    const copy = existing.properties.copy
    if (
      copy &&
      `${copy.source}/${copy.sourceLayer}` === key &&
      Number(existing.properties.osm_id ?? existing.properties.id) === id
    ) {
      c.message = t('userlayers.copy.already', 'Already in this layer.')
      c.select(existing.id)
      return 'already'
    }
  }
  // An icon stays one: its whole shape would be the area it stands for.
  const geometry = f.geometry.type === 'Point' ? f.geometry : await wholeShape(c.map, f)
  const properties: FeatureProps = {
    ...(f.properties as Record<string, unknown>),
    kind: 'copy',
    copy: { source: f.source, sourceLayer: f.sourceLayer!, layer: f.layer.id }
  }
  const featureId = c.store.addFeature(layerId, geometry, properties)
  c.message = t('userlayers.copy.done', 'Copied. Click more, Shift + drag a box for many, or Esc to stop.')
  c.select(featureId)
  return 'copied'
}

/** A building into the active layer (kinds/building.tsx: its shape fixed, the colour
 * for new items), named by its number, with its height kept. */
async function copyBuilding(c: ToolsContext, f: MapGeoJSONFeature): Promise<Copied> {
  const id = buildingId(f)
  const layerId = c.activeLayer()
  const layer = c.store.layers.get(layerId)!
  for (const existing of layer.features.values()) {
    if (id !== undefined && existing.properties.building_id === id) {
      c.message = t('userlayers.copy.already', 'Already in this layer.')
      c.select(existing.id)
      return 'already'
    }
  }
  const [geometry, names, floors] = await Promise.all([
    wholeShape(c.map, f),
    buildingNames(f),
    id !== undefined ? copiedFloors(id) : undefined
  ])
  const name = copiedBuildingName(names)
  const properties: FeatureProps = {
    kind: 'building',
    // Its own name and number ("Cathédrale Notre-Dame · STR-CAT-3"): the number the
    // same on everyone's map.
    ...(name ? { name } : {}),
    ...(id !== undefined ? { building_id: id } : {}),
    ...(typeof f.properties.height === 'number' ? { height: f.properties.height } : {}),
    ...(floors ? { floors } : {})
  }
  const featureId = c.store.addFeature(layerId, geometry, withNewColour(properties))
  c.message = t('userlayers.copy.done', 'Copied. Click more, Shift + drag a box for many, or Esc to stop.')
  c.select(featureId)
  return 'copied'
}

/** A building's floor plan to keep with its copy (web-backend /indoor/building/{id}/plan);
 * undefined when it has none, or the backend is out of reach (copied without). */
async function copiedFloors(building: number): Promise<CopiedFloors | undefined> {
  try {
    const response = await fetch(`${BACKEND_BASE_URL}/indoor/building/${building}/plan`)
    if (!response.ok) return undefined
    const plan = (await response.json()) as CopiedFloors
    return plan.levels.length ? plan : undefined
  } catch {
    // Out of reach: the building copied without its floors.
    return undefined
  }
}
