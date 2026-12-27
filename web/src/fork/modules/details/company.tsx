// Fork: a company's establishment's card, picked in the search (web-backend
// search/companies.py, INSEE's SIRENE):
// what it does, its company, address, whether it is open, its workforce and SIRET;
// then the people and companies running its company (INPI's register: web-backend
// company.py), filled in when they come.
import { BACKEND_BASE_URL } from '../../config.ts'
import { t } from '../../core/i18n.ts'
import { workforceText } from '../../core/workforce.ts'
import { debugMode } from '../../services/debug-mode.ts'
import type { CompanyDetails } from '../../types.ts'
import { DetailsCard, type DetailsRow } from '../../ui/details.tsx'
import { useChanges } from '../../ui/react/use-changes.ts'
import { useLoaded } from '../../ui/react/use-loaded.ts'
import type { CompanyFound, CompanyOfficer } from './company.types.ts'
import { showCompaniesOf } from './person.tsx'

/** Opens a company's card: its head office, as the search finds it. */
export type OpenCompany = (headOffice: CompanyFound) => void
/** Opens the card of someone running companies. */
export type OpenManager = (person: string, name: string) => void

// A SIRET is its company's SIREN (9 digits) and the establishment's number.
const SIREN_DIGITS = 9

interface CompanyCardProps {
  name: string
  activity: string | undefined
  company: CompanyDetails
  /** Opens another company's card (one running this one). */
  openCompany: OpenCompany
  openManager: OpenManager
}

/** The company's card, its people once they come. */
export function CompanyCard({ name, activity, company, openCompany, openManager }: CompanyCardProps) {
  const officers = useLoaded(officersOf, company.siret.slice(0, SIREN_DIGITS))
  return (
    <DetailsCard title={name} rows={companyRows(activity, company)}>
      {officers?.length ? (
        <People officers={officers} openCompany={openCompany} openManager={openManager} />
      ) : null}
    </DetailsCard>
  )
}

function companyRows(activity: string | undefined, company: CompanyDetails): DetailsRow[] {
  return [
    [t('details.company.what', 'What'), activityText(activity, company.activity)],
    [t('details.company.company', 'Company'), company.legal_name ?? undefined],
    [t('details.company.address', 'Address'), company.address ?? undefined],
    [
      t('details.company.place', 'Place'),
      company.rough ? t('details.company.rough', 'Approximate: INSEE only knows the town') : undefined
    ],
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

function year(date: string | null): string | undefined {
  return date ? date.slice(0, 4) : undefined
}

/** The company's officers (web-backend company.py); none when the backend is out of
 * reach or hasn't INPI's register. */
async function officersOf(siren: string): Promise<CompanyOfficer[] | null> {
  try {
    const response = await fetch(`${BACKEND_BASE_URL}/company/${siren}/officers`)
    return response.ok ? ((await response.json()) as CompanyOfficer[]) : null
  } catch {
    // Out of reach: the card without its people.
    return null
  }
}

interface PeopleProps {
  officers: CompanyOfficer[]
  openCompany: OpenCompany
  openManager: OpenManager
}

/** "People": a line each, opening its own card; the other companies someone runs are
 * shown on the map from it. */
function People({ officers, openCompany, openManager }: PeopleProps) {
  useChanges(debugMode)
  return (
    <section className="oim-company-people oim-details-section">
      <h3>{t('details.company.people', 'People')}</h3>
      <ul>
        {officers.map((officer, at) => (
          <li key={at}>
            <OfficerName officer={officer} openCompany={openCompany} openManager={openManager} />
            {officerDetails(officer)}
            <OtherCompanies officer={officer} />
          </li>
        ))}
      </ul>
    </section>
  )
}

interface OfficerNameProps {
  officer: CompanyOfficer
  openCompany: OpenCompany
  openManager: OpenManager
}

function OfficerName({ officer, openCompany, openManager }: OfficerNameProps) {
  const { name, person, head_office } = officer
  if (!head_office && !person) return name
  const open = () => {
    if (head_office) openCompany(head_office)
    else if (person) openManager(person, name)
  }
  return (
    <button type="button" className="oim-details-link" onClick={open}>
      {name}
    </button>
  )
}

/** "Other companies (3)": all those they run, on the map. */
function OtherCompanies({ officer: { person, companies, name } }: { officer: CompanyOfficer }) {
  const others = (companies ?? 0) - 1
  if (!person || others < 1) return null
  return (
    <>
      {' · '}
      <button type="button" className="oim-details-link" onClick={() => showCompaniesOf(person, name)}>
        {t('details.company.others', 'Other companies ({{count}})', { count: others })}
      </button>
    </>
  )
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
