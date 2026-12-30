// Fork: My layers' map tools (tools.ts): the status tool picks things of the map (a click
// each, or all in a box: drag-box.ts), to give them all a status at once
// (ui/status-picks.tsx).
import type { MapGeoJSONFeature, MapMouseEvent } from 'maplibre-gl'
import { Changes } from '../../../../core/changes.ts'
import { inBatches } from '../../../../core/batches.ts'
import { t } from '../../../../core/i18n.ts'
import { numberedSubject, subjectKey } from '../../model/status.ts'
import type { FeatureSubject } from '../../model/status.types.ts'
import { geometryCentre } from '../geometry.ts'
import { canHaveStatus, featureSubject } from '../map-feature.ts'
import type { ToolsContext } from '../tools.types.ts'
import { mapFeaturesIn } from './copy.ts'
import type { ScreenBox } from './drag-box.ts'

/** A thing of the map a status can be about. */
export interface Thing {
  about: FeatureSubject
  feature: MapGeoJSONFeature
}

/** As many as can be picked: each new status asks the backend for its shape and name. */
export const MOST_PICKED = 300
// Around a click, in pixels.
const CLICK_REACH = 4

/** The things picked, each once. */
export class PickedThings extends Changes {
  private things = new Map<string, Thing>()

  all(): Thing[] {
    return [...this.things.values()]
  }

  /** Adds those not picked yet, up to MOST_PICKED. */
  add(things: Thing[]) {
    for (const thing of things)
      if (this.things.size < MOST_PICKED) this.things.set(subjectKey(thing.about), thing)
    this.notify()
  }

  /** Picks it, or takes it out. */
  toggle(thing: Thing) {
    if (this.things.has(subjectKey(thing.about))) this.remove([thing])
    else this.add([thing])
  }

  remove(things: Thing[]) {
    for (const { about } of things) this.things.delete(subjectKey(about))
    this.notify()
  }

  clear() {
    if (!this.things.size) return
    this.things.clear()
    this.notify()
  }
}

/** The topmost thing under the pointer that can have a status. */
export function thingAt(c: ToolsContext, { point: { x, y } }: MapMouseEvent): MapGeoJSONFeature | undefined {
  const around: ScreenBox = [
    [x - CLICK_REACH, y - CLICK_REACH],
    [x + CLICK_REACH, y + CLICK_REACH]
  ]
  return mapFeaturesIn(c, around).find((feature) => canHaveStatus(c.map, feature))
}

/** A click with the tool: the thing there picked, or taken out. */
export async function pickAt(c: ToolsContext, e: MapMouseEvent) {
  const feature = thingAt(c, e)
  const thing = feature && (await thingOf(c, feature))
  if (c.tool.mode !== 'status') return
  if (thing) c.picked.toggle(thing)
  say(c, thing ? c.hint : nothingThere())
}

/** These, picked together: the status tool started on them (a Shift + click). */
export async function pickFeatures(c: ToolsContext, features: MapGeoJSONFeature[]) {
  const things = await thingsOf(c, features)
  if (c.tool.mode === 'status') c.picked.add(things)
}

/** Everything in the box picked, on top of what was. */
export async function pickAllIn(c: ToolsContext, box: ScreenBox) {
  const inside = mapFeaturesIn(c, box).filter(
    (feature) => canHaveStatus(c.map, feature) && middleIn(c, box, feature)
  )
  const before = c.picked.all().length
  const things = await thingsOf(c, onceEach(inside).slice(0, MOST_PICKED))
  if (c.tool.mode !== 'status') return
  c.picked.add(things)
  const full = before + onceEach(inside).length > MOST_PICKED && c.picked.all().length === MOST_PICKED
  if (full) say(c, tooMany())
  else say(c, things.length ? c.hint : nothingThere())
}

/** Its middle is in the box: a big area the box is only a corner of isn't in it. */
function middleIn(c: ToolsContext, [[x0, y0], [x1, y1]]: ScreenBox, feature: MapGeoJSONFeature): boolean {
  const { x, y } = c.map.project(geometryCentre(feature.geometry))
  return x >= x0 && x <= x1 && y >= y0 && y <= y1
}

/** A thing cut by the tiles, or drawn as an area and as an icon, once; those without a
 * number stay (told apart by their place, asked from the backend: PickedThings). */
function onceEach(features: MapGeoJSONFeature[]): MapGeoJSONFeature[] {
  const seen = new Set<string>()
  return features.filter((feature) => {
    const numbered = numberedSubject(feature)
    if (!numbered) return true
    const key = subjectKey(numbered)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

async function thingsOf(c: ToolsContext, features: MapGeoJSONFeature[]): Promise<Thing[]> {
  const things = await inBatches(features, (feature) => thingOf(c, feature))
  return things.filter((thing) => thing !== null)
}

async function thingOf(c: ToolsContext, feature: MapGeoJSONFeature): Promise<Thing | null> {
  const about = await featureSubject(c.map, feature)
  return about && { about, feature }
}

function say(c: ToolsContext, message: string) {
  c.message = message
  c.notify()
}

function nothingThere(): string {
  return t(
    'userlayers.status.nothing',
    'Nothing there can have a status: click a pylon, a substation, a site, a building... (not a line)'
  )
}

function tooMany(): string {
  return t('userlayers.status.too-many', 'Only {{count}} things at once: the rest were left out.', {
    count: MOST_PICKED
  })
}
