// Fork: a company's establishment's card, picked in the search (web-backend
// search/companies.py, INSEE's SIRENE; or a person running it, search/officers.py):
// what it does, its company, address, whether it is open, its workforce and SIRET;
// then the people and companies running its company (INPI's register: web-backend
// company.py), filled in when they come.
import { el, setChildren } from 'redom'
import { BACKEND_BASE_URL } from '../../config.ts'
import { t } from '../../core/i18n.ts'
import { debugMode } from '../../services/debug-mode.ts'
import type { CompanyDetails } from '../../types.ts'
import { type DetailsRow, detailsCard } from '../../ui/details.ts'
import type { CompanyFound, CompanyOfficer } from './company.types.ts'
import './company.css'

// A SIRET is its company's SIREN (9 digits) and the establishment's number.
const SIREN_DIGITS = 9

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

/** The card; `openCompany` opens another company's (one running this one). */
export function companyCard(
  name: string,
  activity: string | undefined,
  company: CompanyDetails,
  openCompany: (headOffice: CompanyFound) => void
): HTMLElement {
  const people = el('section.oim-company-people')
  void officersOf(company.siret.slice(0, SIREN_DIGITS)).then((officers) =>
    showPeople(people, officers, openCompany)
  )
  const rows = companyRows(activity, company)
  return detailsCard(name, rows, people)
}

function companyRows(activity: string | undefined, company: CompanyDetails): DetailsRow[] {
  return [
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
  ]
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

/** The company's officers (web-backend company.py); none when the backend is out of
 * reach or hasn't INPI's register. */
async function officersOf(siren: string): Promise<CompanyOfficer[]> {
  try {
    const response = await fetch(`${BACKEND_BASE_URL}/company/${siren}/officers`)
    return response.ok ? ((await response.json()) as CompanyOfficer[]) : []
  } catch {
    // Out of reach: the card without its people.
    return []
  }
}

/** "People": a line each, a company running it clickable to its own card. */
function showPeople(
  section: HTMLElement,
  officers: CompanyOfficer[],
  openCompany: (headOffice: CompanyFound) => void
) {
  if (officers.length === 0) return
  const lines = officers.map((officer) =>
    el('li', officerName(officer, openCompany), officerDetails(officer))
  )
  setChildren(section, [el('h3', t('details.company.people', 'People')), el('ul', lines)])
}

function officerName(officer: CompanyOfficer, openCompany: (headOffice: CompanyFound) => void): Node {
  const headOffice = officer.head_office
  if (!headOffice) return document.createTextNode(officer.name)
  const link = el('button.oim-company-officer-link', officer.name, { type: 'button' })
  link.addEventListener('click', () => openCompany(headOffice))
  return link
}

/** What follows an officer's name: ", gérant, since 2012 (born 1958)"; INPI's role
 * code too with debug on. */
export function officerDetails(officer: CompanyOfficer): string {
  const parts: string[] = []
  if (officer.role) parts.push(sentenceCase(officer.role) + roleCode(officer))
  const since = year(officer.since)
  if (since) parts.push(t('details.company.since', 'since {{year}}', { year: since }))
  const born = year(officer.born)
  const text = parts.map((part) => `, ${part}`).join('')
  return born ? `${text} ${t('details.company.born', '(born {{year}})', { year: born })}` : text
}

function roleCode(officer: CompanyOfficer): string {
  return debugMode.on ? ` (${officer.role_code})` : ''
}

/** "Président de SAS" in a sentence: "président de SAS". */
function sentenceCase(label: string): string {
  return label.charAt(0).toLowerCase() + label.slice(1)
}
