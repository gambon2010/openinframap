// Fork: the signal between a line of sight's two ends, with a radio at the observer's
// (web-backend/src/fork/radio/link.py), and the zone around the line that has to stay clear.
import { useLoaded } from '../../../ui/react/use-loaded.ts'
import type { LngLat } from '../../../core/earth.ts'
import type { SightSettings } from '../measure/sight.ts'
import { type Answer, askUntilReady } from './ask.ts'
import type { ReachStep } from './reaches.ts'
import { FIGURE_LIMITS, type RadioFigures, sender } from './settings.ts'

type Link =
  | {
      signal_dbm: number
      /** Above the weakest signal heard; and with nothing in the way. */
      margin_db: number
      clear_margin_db: number
      /** null: not heard. */
      step: ReachStep['name'] | null
    }
  | { reason: 'no_terrain' | 'too_far' }

const LIGHT_M_PER_S = 299_792_458
/** The share of the first Fresnel zone to keep clear for the signal to arrive whole. */
const TO_KEEP_CLEAR = 0.6

/** How far around the line has to stay clear (metres), a distance along it. */
export function clearZone(distance: number, length: number, megahertz: number): number {
  const wave = LIGHT_M_PER_S / (megahertz * 1e6)
  return TO_KEEP_CLEAR * Math.sqrt((wave * distance * (length - distance)) / length)
}

/** The answer; null while it's computed. */
export function useLink(
  from: LngLat,
  to: LngLat,
  settings: SightSettings,
  radio: RadioFigures
): Answer<Link> | null {
  const question = new URLSearchParams({
    ...sender(from, radio),
    to_lon: to[0].toFixed(6),
    to_lat: to[1].toFixed(6),
    antenna: String(radioHeight(settings.observer)),
    listener: String(radioHeight(settings.target)),
    trees: String(settings.trees),
    buildings: String(settings.buildings)
  }).toString()
  return useLoaded(askLink, question)
}

const askLink = (question: string) => askUntilReady<Link>(`link?${question}`)

/** The formula takes no antenna lower than this. */
export const LOWEST_ANTENNA_M = FIGURE_LIMITS.antenna.min

const radioHeight = (metres: number) => Math.max(metres, LOWEST_ANTENNA_M)
