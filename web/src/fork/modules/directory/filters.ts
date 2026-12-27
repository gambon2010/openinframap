// Fork: a directory search's filters, as the backend takes them (web-backend
// directory/filters.py): a text per parameter, an empty one left out.
import { t } from '../../core/i18n.ts'

export type FilterName =
  | 'people'
  | 'name'
  | 'activity'
  | 'area'
  | 'near'
  | 'inside'
  | 'state'
  | 'opened'
  | 'closed'
  | 'employees'
  | 'form'
  | 'category'
  | 'head_offices'
  | 'exact_places'
  | 'run_by'
  | 'person'
  | 'born'
  | 'home'
  | 'role'
  | 'runs'
  | 'office'
  | 'label'

export type Filters = Partial<Record<FilterName, string>>

/** Those that alone find every company in France: not a search yet (filters.py
 * `narrowed`; a test checks they agree). */
export const NOT_NARROWING: FilterName[] = ['people', 'state', 'head_offices', 'exact_places']
/** Those about the company. */
export const ABOUT_COMPANY: FilterName[] = [
  'name',
  'activity',
  'opened',
  'closed',
  'employees',
  'form',
  'category',
  'area',
  'near',
  'inside'
]
/** Those about the people running companies, and those only elected officials have (not
 * used when it's companies that are listed). */
export const ABOUT_MANAGER: FilterName[] = ['person', 'born', 'home', 'role', 'runs']
export const ABOUT_ELECTED: FilterName[] = ['office', 'label']

/** Those whose value is a list of codes, each with a name. */
const NAMED: FilterName[] = ['activity', 'form', 'area', 'role', 'home', 'office', 'label']

/** The shortest name searched (search/companies.py query_words). */
export const SHORTEST_NAME = 3

export function narrows(filters: Filters): boolean {
  const ignored = filters.people ? NOT_NARROWING : [...NOT_NARROWING, ...ABOUT_ELECTED]
  return Object.keys(filters).some((name) => !ignored.includes(name as FilterName))
}

/** What a filter's code is known by among the names: "30" is a role and an activity. */
export const nameKey = (filter: FilterName, code: string): string => `${filter}:${code}`

/** The filters with one set, or taken out when empty. */
export function withFilter(filters: Filters, name: FilterName, value: string): Filters {
  const changed = { ...filters, [name]: value }
  if (!value) delete changed[name]
  return changed
}

/** A list of codes ("67,68"). */
export const codesOf = (value: string | undefined): string[] => (value ? value.split(',') : [])

/** From one value to another ("1950..1959"), either may be missing. */
export function spanOf(value: string | undefined): [from: string, to: string] {
  const [from = '', to = ''] = (value ?? '').split('..')
  return [from, to]
}

export const spanText = (from: string, to: string): string => (from || to ? `${from}..${to}` : '')

const YEAR_FIRST = /^((?:1[89]|20)\d{2})(?:[-/](\d{1,2}))?$/
const MONTH_FIRST = /^(\d{1,2})[-/]((?:1[89]|20)\d{2})$/

/** A year or a month as typed ("1959", "1959-3", "03/1959"), as the backend reads it;
 * null if it's neither. */
export function readPeriod(typed: string): string | null {
  const text = typed.trim()
  if (!text) return ''
  const yearFirst = YEAR_FIRST.exec(text)
  const monthFirst = MONTH_FIRST.exec(text)
  const [year, month] = monthFirst ? [monthFirst[2], monthFirst[1]] : [yearFirst?.[1], yearFirst?.[2]]
  if (!year) return null
  if (!month) return year
  const valid = Number(month) >= 1 && Number(month) <= 12
  return valid ? `${year}-${month.padStart(2, '0')}` : null
}

export interface Near {
  lon: number
  lat: number
  km: number
}

export function nearOf(value: string | undefined): Near | null {
  if (!value) return null
  const [lon, lat, km] = value.split('~').map(Number)
  return { lon, lat, km }
}

export const nearText = ({ lon, lat, km }: Near): string => `${lon.toFixed(5)}~${lat.toFixed(5)}~${km}`

/** An area's corners. */
export function cornersOf(value: string | undefined): [number, number][] {
  const numbers = value ? value.split('~').map(Number) : []
  const corners: [number, number][] = []
  for (let at = 0; at + 1 < numbers.length; at += 2) corners.push([numbers[at], numbers[at + 1]])
  return corners
}

/** What a search is about, in a few words ("Boulangerie, Bas-Rhin"): the codes by
 * their names. */
export function describe(filters: Filters, names: ReadonlyMap<string, string>): string {
  const typed = [filters.name, filters.person].filter(Boolean)
  const words = typed.map((text) => `“${text}”`)
  for (const filter of filters.people ? NAMED : NAMED.filter((name) => !ABOUT_ELECTED.includes(name))) {
    words.push(...codesOf(filters[filter]).map((code) => names.get(nameKey(filter, code)) ?? code))
  }
  words.push(...aboutPerson(filters, names))
  if (filters.near)
    words.push(t('directory.within', 'within {{km}} km of a point', { km: nearOf(filters.near)?.km }))
  if (filters.inside) words.push(names.get('inside') ?? t('directory.inside-area', 'inside an area'))
  return words.join(', ')
}

function aboutPerson({ born, runs, run_by }: Filters, names: ReadonlyMap<string, string>): string[] {
  const words: string[] = []
  if (born) words.push(t('directory.born-in', 'born {{period}}', { period: spanOf(born).join('–') }))
  if (runs) words.push(t('directory.runs-many', 'at least {{count}} companies', { count: Number(runs) }))
  if (run_by) {
    const name = names.get(nameKey('run_by', run_by)) ?? run_by
    words.push(t('directory.run-by', 'run by {{name}}', { name }))
  }
  return words
}
