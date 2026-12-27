// Fork: what the directory says of a result, a company, a person running some or an
// elected official: its line in the list, its marker's notes.
import { electedTitle } from '../../core/elected.ts'
import { t } from '../../core/i18n.ts'
import type { ElectedDetails, ManagerDetails } from '../../types.ts'
import type { FoundResult } from './backend.ts'

/** What tells it from the others of its list. */
export function keyOf({ company, officer, elected }: FoundResult): string | undefined {
  return company?.siret ?? officer?.person ?? elected?.person
}

/** What's under its name: "Boulangerie · 1 rue du Four, 67000 Strasbourg · closed". */
export function detailsOf(result: FoundResult): string {
  return partsOf(result).filter(Boolean).join(' · ')
}

/** What its marker says in My layers, a line each. */
export function notesOf(result: FoundResult): string {
  const { company } = result
  const parts = company
    ? [result.subtype, company.address, `SIRET ${company.siret}`]
    : [...partsOf(result), result.officer?.companies[0]?.head_office.company?.address]
  return parts.filter(Boolean).join('\n')
}

type Part = string | null | undefined

function partsOf({ subtype, company, officer, elected }: FoundResult): Part[] {
  if (officer) return managerParts(officer)
  if (elected) return officialParts(subtype, elected)
  return [subtype, company?.address, company?.closed && t('directory.closed-line', 'closed')]
}

/** "Gérant, LE FOURNIL and 3 more · born 1964". */
function managerParts({ companies, companies_count, born }: ManagerDetails): Part[] {
  const [first] = companies
  const run = first && [first.role, first.head_office.name].filter(Boolean).join(', ')
  const others = companies_count - 1
  return [
    run && others > 0
      ? t('directory.and-more', '{{company}} and {{others}} more', { company: run, others })
      : run,
    bornText(born)
  ]
}

function officialParts(office: string | undefined, { kind, area, born }: ElectedDetails): Part[] {
  return [[office ?? electedTitle(kind), area].filter(Boolean).join(', '), bornText(born)]
}

const bornText = (born: string | null): Part =>
  born && t('directory.born-line', 'born {{year}}', { year: born.slice(0, 4) })
