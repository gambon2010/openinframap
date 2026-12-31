// Fork: the search box's recent searches: the last ones picked, shown when the empty
// box gets the focus (fork/index.ts forkSearchFocused). Kept in this browser only, for
// the account that picked them (a convenience: core/storage.ts).
import { readJson, writeJson } from '../../core/storage.ts'
import { lastAccount } from '../../services/account.ts'
import type { SearchResult } from '../../../search/search.ts'
import { RECENT_KEY, RECENT_MAX } from './search.constants.ts'

const key = () => `${RECENT_KEY}.${lastAccount()}`

/** The recent searches, the latest first. */
export function recentSearches(): SearchResult[] {
  const stored = readJson<SearchResult[]>(key(), [])
  return Array.isArray(stored) ? stored : []
}

/** A picked result remembered first, without an earlier copy of it (same name and
 * place), the oldest dropped past RECENT_MAX. */
export function rememberSearch(result: SearchResult) {
  const others = recentSearches().filter((r) => !samePlace(r, result))
  writeJson(key(), [result, ...others].slice(0, RECENT_MAX))
}

function samePlace(a: SearchResult, b: SearchResult): boolean {
  return a.name === b.name && a.latitude === b.latitude && a.longitude === b.longitude
}
