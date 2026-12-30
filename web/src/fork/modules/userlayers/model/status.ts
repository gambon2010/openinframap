// Fork: statuses on map features (docs/plans/archive/statuses.md, spec 10.11): what a layer
// says of a real thing on the map (a substation, a hospital, a building): working,
// threatened, damaged, destroyed. An item of its layer, tied to the feature. Pure.
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { t } from '../../../core/i18n.ts'
import { BUILDINGS_SOURCE_LAYER, buildingId, isBuildingLayer } from '../../../core/buildings.ts'
import { MERGED_SITE, mergedSiteNumber } from '../../../core/map-data.ts'
import { relativeTime } from './fields.ts'
import type { UserFeature, UserLayer } from './model.ts'
import { STATES } from './status.constants.ts'
import type { CarriedLine, FeatureStatus, StatusState, FeatureSubject } from './status.types.ts'

type TileFeature = Pick<MapGeoJSONFeature, 'id' | 'sourceLayer' | 'properties' | 'layer'>

// Open data (extra.*) is numbered again at each import: what carries an official
// number that stays, and the field it's in.
const OFFICIAL_NUMBERS: Record<string, string> = {
  extra_facility: 'aiot',
  extra_radio_site: 'support'
}
const OPEN_DATA_PREFIX = 'extra_'
// A thing drawn as an area and as an icon is two tile layers, one status.
const SHAPE_SUFFIX = /_(point|polygon|area)$/
// About a metre.
const PLACE_DECIMALS = 5

/** What tells a map feature apart from the others for good: its number, or null when
 * only its place can (subjectAt). */
export function numberedSubject(feature: TileFeature): FeatureSubject | null {
  if (isBuildingLayer(feature.layer.id)) {
    const id = buildingId(feature)
    return id === undefined ? null : { layer: BUILDINGS_SOURCE_LAYER, id }
  }
  const tileLayer = feature.sourceLayer ?? ''
  const firstPart = mergedSiteNumber(feature)
  if (firstPart !== null) return { layer: MERGED_SITE, id: firstPart }
  const field = tileLayer.startsWith(OPEN_DATA_PREFIX) ? OFFICIAL_NUMBERS[tileLayer] : 'osm_id'
  const value = field ? feature.properties[field] : undefined
  if (value === undefined || value === null || value === '' || !Number.isFinite(Number(value))) return null
  return { layer: tileLayer.replace(SHAPE_SUFFIX, ''), id: Number(value) }
}

/** An open data feature without a lasting number: known by its place. */
export function subjectAt(tileLayer: string, [lon, lat]: GeoJSON.Position): FeatureSubject {
  return { layer: tileLayer, at: [Number(lon.toFixed(PLACE_DECIMALS)), Number(lat.toFixed(PLACE_DECIMALS))] }
}

/** The same for two statuses about the same feature. */
export function subjectKey(about: FeatureSubject): string {
  return about.id !== undefined ? `${about.layer}:${about.id}` : `${about.layer}@${about.at?.join(',')}`
}

/** A layer's status items about a feature, the one seen last first (more than one only
 * when two people each made one). */
export function statusesIn(layer: UserLayer, key: string): UserFeature[] {
  return [...layer.features.values()]
    .filter((item) => item.properties.status && subjectKey(item.properties.status.about) === key)
    .sort((a, b) => seenAt(b) - seenAt(a))
}

/** What a layer says of a feature: its status item, if any. */
export function statusIn(layer: UserLayer, key: string): UserFeature | undefined {
  return statusesIn(layer, key)[0]
}

function seenAt(item: UserFeature): number {
  return Date.parse(item.properties.status?.seen_at ?? '') || 0
}

/** A status as the map draws it. */
export interface ShownStatus {
  item: UserFeature
  status: FeatureStatus
  /** Another layer shown says something else of the same feature. */
  disputed: boolean
}

/** One status per feature from the layers shown (top first): the top layer's. */
export function shownStatuses(layers: UserLayer[]): ShownStatus[] {
  const shown = new Map<string, ShownStatus>()
  for (const layer of layers) {
    for (const { key, item, status } of latestStatuses(layer)) {
      const above = shown.get(key)
      if (!above) shown.set(key, { item, status, disputed: false })
      else if (above.status.state !== status.state) above.disputed = true
    }
  }
  return [...shown.values()]
}

/** A power line with something wrong at one of its pylons at least. */
export interface AffectedLine {
  line: CarriedLine
  /** The worst of its pylons'. */
  status: FeatureStatus
}

/** The lines of the pylons said threatened, damaged or destroyed, each once. */
export function affectedLines(shown: ShownStatus[]): AffectedLine[] {
  const affected = new Map<string, AffectedLine>()
  for (const { status } of shown.filter(({ status }) => isTrouble(status.state)))
    for (const line of status.lines ?? []) {
      const key = line.ways.join()
      const other = affected.get(key)
      if (!other || worse(status.state, other.status.state)) affected.set(key, { line, status })
    }
  return [...affected.values()]
}

/** Something's wrong: any state but Working. */
export function isTrouble(state: StatusState): boolean {
  return state !== 'working'
}

/** The states are in order, from the best to the worst. */
function worse(state: StatusState, than: StatusState): boolean {
  return STATES.indexOf(state) > STATES.indexOf(than)
}

/** What a layer says of a power line's pylons (`way`: one of the line's), the worst first. */
export function pylonStatuses(layer: UserLayer, way: number): UserFeature[] {
  const badness = (item: UserFeature) => STATES.indexOf(item.properties.status?.state ?? 'working')
  return [...latestStatuses(layer)]
    .filter(({ status }) => isTrouble(status.state) && status.lines?.some((line) => line.ways.includes(way)))
    .map(({ item }) => item)
    .sort((a, b) => badness(b) - badness(a))
}

/** A layer's statuses, one per feature (as statusIn). */
function latestStatuses(layer: UserLayer) {
  const latest = new Map<string, { key: string; item: UserFeature; status: FeatureStatus }>()
  for (const item of layer.features.values()) {
    const status = item.properties.status
    if (!status) continue
    const key = subjectKey(status.about)
    const other = latest.get(key)
    if (!other || seenAt(item) > seenAt(other.item)) latest.set(key, { key, item, status })
  }
  return latest.values()
}

export function stateName(state: StatusState): string {
  const names: Record<StatusState, string> = {
    working: t('userlayers.state.working', 'Working'),
    threatened: t('userlayers.state.threatened', 'Threatened'),
    damaged: t('userlayers.state.damaged', 'Damaged'),
    destroyed: t('userlayers.state.destroyed', 'Destroyed')
  }
  return names[state]
}

/** "Destroyed, not confirmed". */
export function statusWords(status: Pick<FeatureStatus, 'state' | 'unconfirmed'>): string {
  const name = stateName(status.state)
  return status.unconfirmed ? `${name}, ${t('userlayers.state.unconfirmed', 'not confirmed')}` : name
}

/** "seen 2 h ago". */
export function seenWords(status: Pick<FeatureStatus, 'seen_at'>, now = new Date()): string {
  return t('userlayers.state.seen', 'seen {{when}}', { when: relativeTime(new Date(status.seen_at), now) })
}
