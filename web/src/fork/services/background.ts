// Fork: what's under the map's data, chosen in Settings → Background
// (modules/background): the background map (in the fork's colours:
// modules/map-sources/palette.ts) or satellite imagery (drawn by modules/satellite,
// which says here what imagery there is). They meet here: modules don't import each
// other. Kept in this browser; the map at first.
import type { Map } from 'maplibre-gl'
import { Changes } from '../core/changes.ts'
import { readText, writeText } from '../core/storage.ts'

type BackgroundMode = 'map' | 'satellite'

export type Bounds = [west: number, south: number, east: number, north: number]

/** The satellite imagery there is (modules/satellite). */
export interface Imagery {
  /** Its last zoom. */
  maxzoom: number
  /** Whether it covers any of a view (false: imagery can't be picked). */
  covers: (view: Bounds) => Promise<boolean>
}

const MODE_KEY = 'oim-background-mode'

/** The mode as kept (anything else: the map). */
export function readMode(kept: string | null): BackgroundMode {
  return kept === 'satellite' ? kept : 'map'
}

/** Follows each choice (onChange), and the imagery there is once it's known. */
class Background extends Changes {
  private picked = readMode(readText(MODE_KEY))
  private offered: Imagery | null = null

  /** What's shown: the map, or imagery once there is some. */
  mode(): BackgroundMode {
    return this.offered ? this.picked : 'map'
  }

  /** What was chosen (imagery may be chosen before it's known). */
  chosen(): BackgroundMode {
    return this.picked
  }

  choose(chosen: BackgroundMode) {
    this.picked = chosen
    writeText(MODE_KEY, chosen)
    this.notify()
  }

  imagery(): Imagery | null {
    return this.offered
  }

  /** The satellite module, when it has imagery. */
  offerImagery(offered: Imagery) {
    this.offered = offered
    // The mode kept may be imagery: it shows now.
    this.notify()
  }
}

export const background = new Background()

type PaintProperty = Parameters<Map['setPaintProperty']>[1]
type PaintValue = Parameters<Map['setPaintProperty']>[2]

/** A paint value over the map, and over imagery. */
interface BackgroundValues {
  map: PaintValue
  imagery: PaintValue
}

/**
 * A paint property that follows the background: one value over the map, another
 * over imagery (e.g. dark outlines on the map, white ones on satellite photos).
 * Applied now and after each change.
 */
export function followBackground(
  map: Map,
  layerId: string,
  property: PaintProperty,
  values: BackgroundValues
) {
  const apply = () => {
    if (!map.getLayer(layerId)) return
    map.setPaintProperty(layerId, property, background.mode() === 'map' ? values.map : values.imagery)
  }
  apply()
  map.on('style.load', apply)
  background.onChange(apply)
}
