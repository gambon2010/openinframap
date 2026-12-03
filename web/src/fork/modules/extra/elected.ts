// Fork: an elected official's line in the search's list (web-backend search/elected.py):
// their office (or what they are), where, and their list's political label.
import { electedTitle } from '../../core/elected.ts'
import type { BackendSearchResult } from '../../types.ts'

/** "Maire, Molsheim · Divers centre", "Community councillor, Cc De La Region De
 * Molsheim-Mutzig": a municipal mandate by its commune, the others by what they're for. */
export function electedDescription(result: BackendSearchResult): string {
  const elected = result.elected
  if (!elected) return result.subtype ?? ''
  const role = result.subtype ?? electedTitle(elected.kind)
  const where = elected.kind === 'cm' ? result.town : elected.area
  const description = [role, where].filter(Boolean).join(', ')
  return elected.label ? `${description} · ${elected.label}` : description
}
