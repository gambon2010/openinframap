// Fork: the saved places of the satellite dates, found by the search box by their names.
import type { ISearchProvider, SearchResult } from '../../../search/search.ts'
import { t } from '../../core/i18n.ts'
import type { Place } from './backend.ts'
import { areaNamed, edgesOf } from './squares.ts'

/** Just under My layers' items (userlayers/search.ts), above the map's results. */
const SCORE = 0.93

export class PlaceSearch implements ISearchProvider {
  private readonly found = new WeakMap<SearchResult, Place>()

  constructor(private readonly places: () => Place[]) {}

  async search(query: string): Promise<SearchResult[]> {
    const words = query.trim().toLowerCase()
    if (!words) return []
    return this.places()
      .filter((place) => place.name.toLowerCase().includes(words))
      .map((place) => this.resultOf(place))
  }

  /** The place a picked result is, if it's one. */
  picked(result: SearchResult): Place | undefined {
    return this.found.get(result)
  }

  private resultOf(place: Place): SearchResult {
    const { west, south, east, north } = edgesOf(areaNamed(place.area))
    const result = {
      name: place.name,
      description: t('satellite-dates.search', 'Satellite images by date'),
      longitude: (west + east) / 2,
      latitude: (south + north) / 2,
      score: SCORE
    }
    this.found.set(result, place)
    return result
  }
}
