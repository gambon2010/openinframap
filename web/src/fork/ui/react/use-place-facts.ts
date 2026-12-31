// Fork: a clicked place's facts from the backend (services/place-facts.ts), for a card.
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { type PlaceFacts, placeFacts, placeOf } from '../../services/place-facts.ts'
import { useLoaded } from './use-loaded.ts'

/** Null until they come, and for what isn't a place. */
export function usePlaceFacts(feature: MapGeoJSONFeature): PlaceFacts | null {
  return useLoaded(placeFacts, placeOf(feature))
}
