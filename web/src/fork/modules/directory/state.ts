// Fork: the directory's search (index.tsx): its filters, what it found, and which part
// of the panel shows. The panel, the map's layers and the chip follow it.
import { Changes } from '../../core/changes.ts'
import { t } from '../../core/i18n.ts'
import type { DirectoryAsked } from '../../services/requests.ts'
import { Refused, type Found, askFound } from './backend.ts'
import { type FilterName, type Filters, codesOf, describe, nameKey, narrows, withFilter } from './filters.ts'

export type Sort = 'near' | 'newest' | 'oldest' | 'largest'

/** Which of the results the list shows. */
export interface ListView {
  sort: Sort
  page: number
  /** Only those the map shows, as it moves. */
  inView: boolean
  /** Only those at one place (its code: web-backend directory/tiles.py). */
  place?: string
}

/** A search answered. */
export interface FoundSearch {
  filters: Filters
  result: Found
}

const FIRST_VIEW: ListView = { sort: 'near', page: 0, inView: false }

export class Directory extends Changes {
  filters: Filters = {}
  /** What the filters' codes are called (filters.ts nameKey). */
  readonly names = new Map<string, string>()
  /** The last search's results, and its filters: what's on the map. The filters may have
   * changed since, the new answer on its way. */
  found: FoundSearch | null = null
  searching = false
  /** Why the last search failed. */
  problem = ''
  /** The list, open in the panel instead of the filters. */
  list: ListView | null = null
  /** How many times the search was replaced: the fields being typed in start again. */
  replaced = 0
  private request?: AbortController

  set(name: FilterName, value: string) {
    if ((this.filters[name] ?? '') === value) return
    this.filters = withFilter(this.filters, name, value)
    void this.search()
  }

  /** Adds a code to a filter that takes several. */
  add(name: FilterName, code: string, label: string) {
    this.names.set(nameKey(name, code), label)
    const codes = codesOf(this.filters[name])
    if (!codes.includes(code)) this.set(name, [...codes, code].join(','))
  }

  remove(name: FilterName, code: string) {
    const others = codesOf(this.filters[name]).filter((each) => each !== code)
    this.set(name, others.join(','))
  }

  nameOf(name: FilterName, code: string): string {
    return this.names.get(nameKey(name, code)) ?? code
  }

  /** Another search in this one's place (asked by a card, My layers...). */
  replace({ filters, names }: DirectoryAsked) {
    this.filters = filters
    for (const [key, name] of Object.entries(names)) this.names.set(key, name)
    this.list = null
    this.replaced++
    void this.search()
  }

  /** No filters, nothing on the map; still listing companies, or people. */
  clear() {
    const { people } = this.filters
    this.replace({ filters: people ? { people } : {}, names: {} })
  }

  show(view: Partial<ListView>) {
    this.list = { ...(this.list ?? FIRST_VIEW), page: 0, ...view }
    this.notify()
  }

  backToFilters() {
    this.list = null
    this.notify()
  }

  /** What's shown, in a few words. */
  get title(): string {
    return this.found ? describe(this.found.filters, this.names) : ''
  }

  /** Asks for what the filters find; an older search still on its way is dropped. */
  private async search() {
    this.request?.abort()
    const request = new AbortController()
    this.request = request
    const { filters } = this
    this.problem = ''
    this.searching = narrows(filters)
    if (!this.searching) this.found = null
    this.notify()
    if (!this.searching) return
    try {
      const result = await askFound(filters, request.signal)
      if (request.signal.aborted) return
      this.found = { filters, result }
    } catch (error) {
      // Dropped for a newer one, which says how it goes.
      if (request.signal.aborted) return
      this.found = null
      this.problem =
        error instanceof Refused ? error.message : t('directory.out-of-reach', 'The backend doesn’t answer.')
    }
    this.searching = false
    this.notify()
  }
}
