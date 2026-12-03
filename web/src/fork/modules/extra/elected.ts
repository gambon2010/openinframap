// Fork: an elected official's line in the search's list (web-backend search/elected.py):
// their office (or what they are), where, and their list's political label.
import { t } from '../../core/i18n.ts'
import type { BackendSearchResult } from '../../types.ts'

/** What a councillor without an office is, by the register's file (the kinds the
 * search finds: a commune's). */
function councillorTitle(kind: string): string {
  if (kind === 'epci') return t('extra.elected.epci', 'Community councillor')
  if (kind === 'ca') return t('extra.elected.ca', 'District councillor')
  return t('extra.elected.cm', 'Municipal councillor')
}

/** "Maire, Molsheim · Divers centre", "Community councillor, Cc De La Region De
 * Molsheim-Mutzig": a municipal mandate by its commune, the others by what they're for. */
export function electedDescription(result: BackendSearchResult): string {
  const elected = result.elected
  if (!elected) return result.subtype ?? ''
  const role = result.subtype ?? councillorTitle(elected.kind)
  const where = elected.kind === 'cm' ? result.town : elected.area
  const description = [role, where].filter(Boolean).join(', ')
  return elected.label ? `${description} · ${elected.label}` : description
}
