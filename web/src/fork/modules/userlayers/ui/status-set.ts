// Fork: a status given to things of the map, one (its details: status-details.tsx) or
// several at once (status-picks.tsx): made, changed or taken off in the layer new items
// go into, as one undo step. Sent like any item.
import { useState } from 'react'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { inBatches } from '../../../core/batches.ts'
import { buildingId, buildingNames, copiedBuildingName, isBuildingLayer } from '../../../core/buildings.ts'
import type { Changing } from '../../../core/changes.ts'
import { pylonOf, wholeShape } from '../map/map-feature.ts'
import type { Thing } from '../map/tools/pick-things.ts'
import type { UserFeature, UserLayer } from '../model/model.ts'
import { statusIn, statusesIn, subjectKey } from '../model/status.ts'
import type { FeatureStatus, StatusState } from '../model/status.types.ts'
import type { Store } from '../state/store.ts'
import { type StatusChanges, newState } from './status-form.tsx'
import type { Workspace } from './workspace.tsx'

/** Whether the map shows the statuses, or the notes (their Data layers entry). */
export interface MarkDisplay extends Changing {
  shown: () => boolean
  show: () => void
}

/** What a map feature is called in its details: its name, else what it is. */
export type TitleOf = (feature: Pick<MapGeoJSONFeature, 'layer' | 'properties'>) => string

export interface StatusContext {
  ws: Workspace
  display: MarkDisplay
  noteDisplay: MarkDisplay
  titleOf: TitleOf
}

/** The layers a status can go into now. */
export function openLayers(store: Store): UserLayer[] {
  return [...store.layers.values()].filter((layer) => store.view.canEdit(layer))
}

/** The layer it goes into: the active one, else the first that can be changed (none:
 * one is made with the first status, as for any item: Tools.activeLayer). */
export function targetLayer(store: Store): UserLayer | undefined {
  const open = openLayers(store)
  return open.find((layer) => layer.id === store.activeLayer) ?? open[0]
}

/** What the layer says of these things: their status items, where it has one. */
export function statusItems(layer: UserLayer | undefined, things: Thing[]): UserFeature[] {
  if (!layer) return []
  return things.flatMap(({ about }) => statusIn(layer, subjectKey(about)) ?? [])
}

/** A state clicked for these things; `setting`: the one being put in, lit at once (new
 * ones ask the backend for their shape). */
export function useStatePicked(context: StatusContext, things: Thing[]) {
  const [setting, setSetting] = useState<StatusState | null>(null)
  const pick = async (state: StatusState | null) => {
    if (setting) return
    if (!state) {
      removeStatuses(context.ws.store, things)
      return
    }
    setSetting(state)
    try {
      await setStatuses(context, things, state)
    } finally {
      setSetting(null)
    }
  }
  return { setting, pick: (state: StatusState | null) => void pick(state) }
}

/** This state for each of them: the status they have changed, a new one for the others. */
export async function setStatuses(context: StatusContext, things: Thing[], state: StatusState) {
  const { store, tools } = context.ws
  const layerId = tools.activeLayer()
  const without = things.filter(({ about }) => !statusIn(store.layers.get(layerId)!, subjectKey(about)))
  const added = await inBatches(without, (thing) => newStatus(context, thing, state))
  const layer = store.layers.get(layerId)
  // Deleted or locked while the backend answered.
  if (!layer || !store.view.canEdit(layer)) return
  const fresh = new Set(without)
  const had = statusItems(
    layer,
    things.filter((thing) => !fresh.has(thing))
  )
  store.updateFeatures(
    changedItems(layerId, had, newState(state)),
    added.map((feature) => ({ layerId, feature }))
  )
}

/** The same change (not confirmed, seen at...) to the statuses these things have. */
export function changeStatuses(store: Store, things: Thing[], changes: StatusChanges) {
  const layer = targetLayer(store)
  if (layer) store.updateFeatures(changedItems(layer.id, statusItems(layer, things), changes))
}

/** Their statuses taken off the layer (a locked one stays). */
export function removeStatuses(store: Store, things: Thing[]) {
  const layer = targetLayer(store)
  if (!layer) return
  const items = things.flatMap(({ about }) => statusesIn(layer, subjectKey(about)))
  store.deleteFeatures(items.filter(isOpen).map((item) => item.id))
}

const isOpen = (item: UserFeature) => !item.properties.locked

function changedItems(layerId: string, items: UserFeature[], changes: StatusChanges) {
  return items.filter(isOpen).map((item) => {
    const status = { ...item.properties.status, ...changes } as FeatureStatus
    return { layerId, feature: { ...item, properties: { ...item.properties, status } } }
  })
}

/** What an item about a thing keeps of it: its whole shape, its name (a pylon's number
 * with it), a pylon's lines. */
export async function describeThing({ ws, titleOf }: StatusContext, { feature }: Thing) {
  const [geometry, called, pylon] = await Promise.all([
    wholeShape(ws.map, feature),
    nameOf(feature, titleOf(feature)),
    pylonOf(feature)
  ])
  const name = pylon?.number ? `${called} ${pylon.number}` : called
  return { geometry, name, lines: pylon?.lines ?? [] }
}

async function newStatus(context: StatusContext, thing: Thing, state: StatusState) {
  const { geometry, name, lines } = await describeThing(context, thing)
  const status: FeatureStatus = {
    state,
    seen_at: new Date().toISOString(),
    about: thing.about,
    ...(lines.length ? { lines } : {})
  }
  return { geometry, properties: { kind: 'status' as const, name, status } }
}

/** What it's called: a building's name and number, else its details' title. */
async function nameOf(feature: MapGeoJSONFeature, title: string): Promise<string> {
  if (!isBuildingLayer(feature.layer.id) || buildingId(feature) === undefined) return title
  return copiedBuildingName(await buildingNames(feature)) ?? title
}
