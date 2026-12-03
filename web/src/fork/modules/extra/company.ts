// Fork: a company's establishment's line in the search's list (web-backend
// search/companies.py), and a person running one's (search/officers.py): what it does
// or their role, where, and when it closed if it has.
import { t } from '../../core/i18n.ts'
import type { BackendSearchResult } from '../../types.ts'

/** "Boulangerie et boulangerie-pâtisserie, MOLSHEIM", "… · closed in 1995". */
export function companyDescription(result: BackendSearchResult): string {
  const what = result.subtype ?? t('extra.company', 'Company')
  const where = [what, result.town].filter(Boolean).join(', ')
  return withClosed(where, result)
}

/** "Gérant of SCI BOURLETT, MOLSHEIM", "… · closed in 1995". */
export function officerDescription(result: BackendSearchResult): string {
  const role = result.subtype ?? t('extra.officer', 'Officer')
  const company = result.officer?.company_name ?? ''
  const of = t('extra.officer-of', '{{role}} of {{company}}', { role, company })
  return withClosed([of, result.town].filter(Boolean).join(', '), result)
}

function withClosed(description: string, result: BackendSearchResult): string {
  const closed = result.company?.closed
  if (!closed) return description
  return `${description} · ${t('extra.company-closed', 'closed in {{year}}', { year: closed.slice(0, 4) })}`
}
