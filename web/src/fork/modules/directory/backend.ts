// Fork: what the directory asks the backend (web-backend/src/fork/directory/): a search
// is its filters, given again each time.
import { BACKEND_BASE_URL } from '../../config.ts'
import { t } from '../../core/i18n.ts'
import { loadOnce } from '../../core/load-once.ts'
import type { BackendSearchResult } from '../../types.ts'
import type { Filters } from './filters.ts'

export interface FoundDepartement {
  code: string
  name: string
  count: number
}

/** What a search found, in short. */
export interface Found {
  count: number
  /** Found too, but nowhere on the map. */
  unplaced: number
  /** West, south, east, north; null when nothing's found. */
  bounds: [number, number, number, number] | null
  /** Those with the most. */
  departements: FoundDepartement[]
}

/** A result as the search box has it: its card opens the same way. */
export type FoundResult = BackendSearchResult & { name: string; geometry: { coordinates: number[] } }

export interface Page {
  /** How many in the part of the results asked for. */
  count: number
  results: FoundResult[]
}

export interface Choice {
  code: string
  label: string
}

export interface Choices {
  activities: Choice[]
  legal_forms: Choice[]
  roles: Choice[]
  political_labels: Choice[]
}

/** A place to keep a search to, and what tells it from another of the same name. */
export interface Area {
  area: string
  name: string
  within: string
}

/** A search the backend refused, its message for the person. */
class Refused extends Error {}

function refusal(status: number): string {
  if (status === 413) return t('directory.too-many', 'Too many are found to show them all: add a filter.')
  if (status === 504) return t('directory.too-long', 'This search takes too long: add a filter.')
  if (status === 404) return t('directory.no-data', 'The companies aren’t in the database (fr-sirene).')
  return t('directory.failed', 'The search failed ({{status}}).', { status })
}

/** Why a question wasn't answered, for the person. */
export function problemText(error: unknown): string {
  return error instanceof Refused ? error.message : t('directory.out-of-reach', 'The backend doesn’t answer.')
}

/** A path of the directory's, with the search and what's asked of it. */
export function directoryUrl(path: string, filters: Filters, more: Record<string, string> = {}): string {
  return `${BACKEND_BASE_URL}/directory/${path}?${new URLSearchParams({ ...filters, ...more })}`
}

async function answer<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Refused(refusal(response.status))
  return (await response.json()) as T
}

export function askFound(filters: Filters, signal: AbortSignal): Promise<Found> {
  return answer(directoryUrl('found', filters), signal)
}

export function askPage(filters: Filters, view: Record<string, string>): Promise<Page> {
  return answer(directoryUrl('page', filters, view))
}

/** What the filters let one pick, asked once; empty when the backend is out of reach
 * (asked again the next time). */
export function filterChoices(): Promise<Choices> {
  return choices().catch(() => ({ activities: [], legal_forms: [], roles: [], political_labels: [] }))
}
const choices = loadOnce(() => answer<Choices>(`${BACKEND_BASE_URL}/directory/choices`))

/** The places whose name or code starts so; none when the backend is out of reach. */
export async function areasNamed(typed: string): Promise<Area[]> {
  if (!typed.trim()) return []
  const url = `${BACKEND_BASE_URL}/directory/areas?${new URLSearchParams({ query: typed })}`
  return answer<Area[]>(url).catch(() => [])
}
