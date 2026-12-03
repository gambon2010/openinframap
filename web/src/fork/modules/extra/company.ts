// Fork: a company's establishment's line in the search's list (web-backend
// search/companies.py): what it does, where, and when it closed if it has.
import { t } from '../../core/i18n.ts'
import type { BackendSearchResult } from '../../types.ts'

/** "Boulangerie et boulangerie-pâtisserie, MOLSHEIM", "… · closed in 1995". */
export function companyDescription(result: BackendSearchResult): string {
  const what = result.subtype ?? t('extra.company', 'Company')
  const description = [what, result.town].filter(Boolean).join(', ')
  const closed = result.company?.closed
  if (!closed) return description
  return `${description} · ${t('extra.company-closed', 'closed in {{year}}', { year: closed.slice(0, 4) })}`
}
