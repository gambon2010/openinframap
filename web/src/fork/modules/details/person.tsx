// Fork: the card of someone running companies (clicked on one's card, or found in the
// directory): when they were born, the town they live in, then all their companies
// (web-backend directory/people_pages.py: /directory/person), each opening its own card;
// a button shows them all on the map (modules/directory).
import { BACKEND_BASE_URL } from '../../config.ts'
import { t } from '../../core/i18n.ts'
import { searchDirectory } from '../../services/requests.ts'
import type { BackendSearchResult, ManagerDetails, RunCompany } from '../../types.ts'
import { DetailsCard, type DetailsRow } from '../../ui/details.tsx'
import { useLoaded } from '../../ui/react/use-loaded.ts'
import type { OpenCompany } from './company.tsx'

interface PersonCardProps {
  name: string
  person: string
  openCompany: OpenCompany
}

/** The card: their name, the rest when it comes. */
export function PersonCard({ name, person, openCompany }: PersonCardProps) {
  const found = useLoaded(personOf, person)
  const manager = found?.officer
  const rows: DetailsRow[] = [
    [t('details.person.born', 'Born'), manager?.born ? monthText(manager.born) : undefined],
    [t('details.person.home', 'Lives in'), found?.town ?? undefined]
  ]
  return (
    <DetailsCard title={name} rows={rows}>
      {manager && <Companies name={name} manager={manager} openCompany={openCompany} />}
    </DetailsCard>
  )
}

interface CompaniesProps {
  name: string
  manager: ManagerDetails
  openCompany: OpenCompany
}

function Companies({ name, manager, openCompany }: CompaniesProps) {
  const { companies, companies_count, person } = manager
  const missing = companies_count - companies.length
  return (
    <section className="oim-person-companies oim-details-section">
      <h3>{t('details.person.companies', 'Companies ({{count}})', { count: companies_count })}</h3>
      <ul>
        {companies.map((run) => (
          <li key={run.head_office.company?.siret}>
            <button type="button" className="oim-details-link" onClick={() => openCompany(run.head_office)}>
              {run.head_office.name}
            </button>
            {runDetails(run)}
          </li>
        ))}
      </ul>
      {missing > 0 && (
        <p>{t('details.person.missing', '{{count}} more, not in INSEE’s register.', { count: missing })}</p>
      )}
      {companies.length > 1 && (
        <button type="button" className="oim-button" onClick={() => showCompaniesOf(person, name)}>
          {t('details.person.show', 'Show them on the map')}
        </button>
      )}
    </section>
  )
}

/** ", gérant, Molsheim, closed": what follows a company's name. */
function runDetails({ role, head_office }: RunCompany): string {
  const closed = head_office.company?.closed && t('details.person.closed', 'closed')
  return [role, head_office.town, closed]
    .filter(Boolean)
    .map((part) => `, ${part}`)
    .join('')
}

/** All the companies someone runs, open or closed, found by the directory. */
export function showCompaniesOf(person: string, name: string) {
  searchDirectory.ask({
    filters: { run_by: person, state: 'all', head_offices: '1' },
    names: { [`run_by:${person}`]: name }
  })
}

/** "March 1964" for "1964-03"; the few impossible months as they're registered. */
export function monthText(month: string): string {
  const date = new Date(`${month}-01T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return month
  return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

async function personOf(person: string): Promise<BackendSearchResult | null> {
  try {
    const response = await fetch(`${BACKEND_BASE_URL}/directory/person/${person}`)
    return response.ok ? ((await response.json()) as BackendSearchResult | null) : null
  } catch {
    // Out of reach: the card with their name alone.
    return null
  }
}
