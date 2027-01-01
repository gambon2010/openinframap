// Fork: only the places open now (the key's "Open now"): which of the hours in view are
// those of an open place, worked out here, for the map to keep those that have them.
import type { ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl'
import { Changes } from '../../core/changes.ts'
import { type OpeningHours, readHours } from '../../core/opening-hours.ts'
import { mapKey } from '../../ui/key/key-data.tsx'
import { SHOPS_LAYER, SHOPS_SOURCE, SHOPS_SOURCE_LAYER } from './shops.constants.ts'

const REFRESH_MS = 60_000
/** Read in one go between two frames: 0.2 ms each. */
const AT_ONCE = 100

/** Hours and the département they're in, as the filter joins them: "67|Mo-Fr 08:00-12:00". */
type Hours = string
const HOURS: ExpressionSpecification = [
  'concat',
  ['coalesce', ['get', 'department'], ''],
  '|',
  ['coalesce', ['get', 'opening_hours'], '']
]

/** The places to keep: those whose hours are among these. */
export function openOnly(open: Hours[]): ExpressionSpecification {
  return ['in', HOURS, ['literal', open]]
}

export class OpenNow extends Changes {
  on = false
  private map: MapLibreMap | undefined
  /** Those met so far; null: can't be read, so not known to be open. */
  private readonly read = new Map<Hours, OpeningHours | null>()
  private working = false

  watch(map: MapLibreMap) {
    this.map = map
    map.on('idle', () => void this.update())
    setInterval(() => void this.update(), REFRESH_MS)
  }

  toggle(on: boolean) {
    this.on = on
    this.notify()
    if (on) void this.update()
    else mapKey.hider?.keepOnly(SHOPS_LAYER, null)
  }

  /** Read the hours in view not met yet, then keep the open ones. */
  private async update() {
    if (!this.on || this.working) return
    this.working = true
    try {
      await this.readNew(this.inView().filter((hours) => !this.read.has(hours)))
    } catch {
      // The reader didn't load: tried again at the map's next move.
      return
    } finally {
      this.working = false
    }
    if (this.on) mapKey.hider?.keepOnly(SHOPS_LAYER, openOnly(this.openAt(new Date())))
  }

  private async readNew(wanted: Hours[]) {
    for (let from = 0; from < wanted.length; from += AT_ONCE) {
      const some = wanted.slice(from, from + AT_ONCE)
      const read = await Promise.all(some.map(readJoined))
      some.forEach((hours, at) => this.read.set(hours, read[at]))
      // Let the map draw.
      await new Promise((done) => setTimeout(done))
    }
  }

  private inView(): Hours[] {
    const places = this.map?.getSource(SHOPS_SOURCE)
      ? this.map.querySourceFeatures(SHOPS_SOURCE, { sourceLayer: SHOPS_SOURCE_LAYER })
      : []
    const given = places.filter(({ properties }) => properties.opening_hours)
    return [
      ...new Set(given.map(({ properties }) => `${properties.department ?? ''}|${properties.opening_hours}`))
    ]
  }

  private openAt(moment: Date): Hours[] {
    const open = [...this.read].filter(([, hours]) => hours?.isOpen(moment))
    return open.map(([hours]) => hours)
  }
}

function readJoined(hours: Hours): Promise<OpeningHours | null> {
  const bar = hours.indexOf('|')
  return readHours(hours.slice(bar + 1), hours.slice(0, bar))
}
