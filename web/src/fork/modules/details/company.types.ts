import type { BackendSearchResult } from '../../types.ts'

/** One of a company's officers (web-backend company.py, /company/{siren}/officers). */
export interface CompanyOfficer {
  /** "Paul BOEHLER", or a company's name. */
  name: string
  /** INPI's label ("Gérant"); null for a code its table doesn't name. */
  role: string | null
  /** INPI's code ("30"), shown with debug on. */
  role_code: string
  /** ISO dates, seldom given. */
  since: string | null
  /** A person's month and year of birth ("1958-03"). */
  born: string | null
  /** A person's number (their card) and how many companies they run. */
  person: string | null
  companies: number | null
  /** A company's head office as the search finds it, its card opened from this one;
   * null for a person, a foreign company or one SIRENE hasn't. */
  head_office: CompanyFound | null
}

/** A company's establishment as the search finds it (web-backend search/companies.py). */
export type CompanyFound = BackendSearchResult & { name: string; geometry: { coordinates: number[] } }
