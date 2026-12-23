// Fork: a search some of whose providers failed (the backend stops one after 15 s, a
// server is down): what the others found, else said as a failure, not as "no results".
import type { SearchResult } from '../../../search/search.ts'
import { t } from '../../core/i18n.ts'

/** What the providers found together; an error if that's nothing and one failed. */
export function foundByProviders(settled: PromiseSettledResult<SearchResult[]>[]): SearchResult[] {
  const found = settled.flatMap((result) => (result.status === 'fulfilled' ? result.value : []))
  const failure = settled.find((result) => result.status === 'rejected')
  if (found.length === 0 && failure) throw failure.reason
  return found
}

/** What the search box says then. */
export const searchFailedText = () =>
  t('search.failed', 'The search failed or took too long. Try again, or add a word.')
