// Fork: a company's establishment's card, picked in the search (web-backend
// search/companies.py, INSEE's SIRENE): what it does, its company, address, whether it
// is open, its workforce and SIRET.
import { t } from '../../core/i18n.ts'
import type { CompanyDetails } from '../../types.ts'
import { detailsCard } from '../../ui/details.ts'

// INSEE's workforce bands (trancheEffectifs): employees, as a range.
const WORKFORCE: { [band: string]: string } = {
  '00': '0',
  '01': '1–2',
  '02': '3–5',
  '03': '6–9',
  '11': '10–19',
  '12': '20–49',
  '21': '50–99',
  '22': '100–199',
  '31': '200–249',
  '32': '250–499',
  '41': '500–999',
  '42': '1,000–1,999',
  '51': '2,000–4,999',
  '52': '5,000–9,999',
  '53': '10,000+'
}

export function companyCard(
  name: string,
  activity: string | undefined,
  company: CompanyDetails
): HTMLElement {
  return detailsCard(name, [
    [t('details.company.what', 'What'), activityText(activity, company.activity)],
    [t('details.company.company', 'Company'), company.legal_name ?? undefined],
    [t('details.company.address', 'Address'), company.address ?? undefined],
    [t('details.company.state', 'State'), companyState(company)],
    [
      t('details.company.head-office', 'Head office'),
      company.head_office ? t('details.company.yes', 'Yes') : undefined
    ],
    [t('details.company.workforce', 'Employees'), workforceText(company.workforce)],
    ['SIRET', company.siret]
  ])
}

/** "Bakery (10.71C)", the code alone when its label isn't known (older codes). */
function activityText(label: string | undefined, code: string | null): string | undefined {
  if (label && code) return `${label} (${code})`
  return label ?? code ?? undefined
}

/** "Open since 2012", "Closed in 1995 (opened in 1990)", "Open" when not dated. */
export function companyState(company: CompanyDetails): string {
  const opened = year(company.opened)
  const closed = year(company.closed)
  if (closed) {
    return opened
      ? t('details.company.closed-opened', 'Closed in {{closed}} (opened in {{opened}})', { closed, opened })
      : t('details.company.closed', 'Closed in {{closed}}', { closed })
  }
  return opened
    ? t('details.company.open-since', 'Open since {{opened}}', { opened })
    : t('details.company.open', 'Open')
}

export function workforceText(band: string | null): string | undefined {
  if (!band) return undefined
  return WORKFORCE[band] ?? band
}

function year(date: string | null): string | undefined {
  return date ? date.slice(0, 4) : undefined
}
