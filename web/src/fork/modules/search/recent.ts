// Fork: the search box's recent searches: the last ones picked, shown when the empty
// box gets the focus (fork/index.ts forkSearchFocused). Kept in this browser only (a
// convenience: core/storage.ts).
import { readJson, writeJson } from '../../core/storage.ts'
import type { SearchResult } from '../../../search/search.ts'
import { RECENT_KEY, RECENT_MAX } from './search.constants.ts'

/** The recent searches, the latest first. */
export function recentSearches(): SearchResult[] {
  const stored = readJson<SearchResult[]>(RECENT_KEY, [])
  return Array.isArray(stored) ? stored : []
}

/** A picked result remembered first, without an earlier copy of it (same name and
 * place), the oldest dropped past RECENT_MAX. */
export function rememberSearch(result: SearchResult) {
  const others = recentSearches().filter((r) => !samePlace(r, result))
  writeJson(RECENT_KEY, [result, ...others].slice(0, RECENT_MAX))
}

function samePlace(a: SearchResult, b: SearchResult): boolean {
  return a.name === b.name && a.latitude === b.latitude && a.longitude === b.longitude
}
