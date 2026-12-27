// Fork: what one module does when another asks for it (modules never import each
// other): the one that does it says how (`answer`), any other asks.
import type { SearchResult } from '../../search/search.ts'

class Request<Asked> {
  private answered?: (asked: Asked) => void

  answer(does: (asked: Asked) => void) {
    this.answered = does
  }

  ask(asked: Asked) {
    this.answered?.(asked)
  }
}

/** A result's card opened and its place lit, the map staying where it is
 * (modules/details). */
export const openResult = new Request<SearchResult>()

/** A search of the companies and people (modules/directory), replacing the one there. */
export interface DirectoryAsked {
  /** By parameter, as the backend takes them (web-backend directory/filters.py). */
  filters: Record<string, string>
  /** What the codes in them are called, by filter ("area:commune:67447": "Schiltigheim",
   * "inside": "Quarry"; modules/directory/filters.ts nameKey). */
  names: Record<string, string>
}
export const searchDirectory = new Request<DirectoryAsked>()

/** A new layer of My layers, a marker per point (modules/userlayers). */
export interface LayerAsked {
  name: string
  points: { name: string; notes: string; lon: number; lat: number }[]
}
export const makeLayer = new Request<LayerAsked>()
