// Fork: wiki pages kept on this computer, opened on its Kiwix server instead of online
// (docs/plans/archive/offline-wiki.md). The backend says which pages there are, with a feature's
// Wikidata details (`local_pages`: wikidata_offline.py); here, whether the server has them.
import { getWikiUrl } from '../config.ts'
import { t } from '../core/i18n.ts'

/** How long the server has to answer. */
const WAIT_MS = 3000
const THIS_COMPUTER = /^(localhost|127\.0\.0\.1|\[::1\])$/
const GEM = 'gem'
/** The server's list of all its files, each with its address: /content/<file name>. */
const FILES = 'catalog/v2/entries?count=-1'
const FILE_ADDRESS = /href="\/content\/([^"/]+)"/g

/** What the backend says of a feature's pages, by wiki: a language's code, or "gem". */
export interface WikiDetails {
  local_pages?: Record<string, string>
  /** Its picture is its article's: no page of its own on Commons. */
  article_photo?: boolean
  sitelinks?: Record<string, { title: string }>
}

/** A link's attributes, for upstream's to be replaced with (none: online, as it was). */
interface LocalLink {
  href?: string
  title?: string
  className?: string
}

/** The files the server has, none while it doesn't answer. */
let served = new Set<string>()

/** Asks the server whether it's there. */
export async function checkWiki(address = getWikiUrl()): Promise<boolean> {
  const reachable = Boolean(address) && reachableFrom(address, location.hostname)
  served = new Set(reachable ? await filesOf(address) : [])
  return served.size > 0
}

/** An address on "this computer" is another one's when the map is opened from there. */
export function reachableFrom(address: string, page: string): boolean {
  return !THIS_COMPUTER.test(new URL(address).hostname) || THIS_COMPUTER.test(page)
}

async function filesOf(address: string): Promise<string[]> {
  try {
    const list = await fetch(`${withoutSlash(address)}/${FILES}`, { signal: AbortSignal.timeout(WAIT_MS) })
    return [...(await list.text()).matchAll(FILE_ADDRESS)].map(([, file]) => file)
  } catch {
    // Not running: the links go online.
    return []
  }
}

function withoutSlash(address: string): string {
  return address.replace(/\/+$/, '')
}

/** The link to a feature's article: in the language chosen, else English, else any. */
export function wikipediaLink({ local_pages: pages = {} }: WikiDetails, language: string): LocalLink {
  const languages = [language, 'en', ...Object.keys(pages).filter((wiki) => wiki !== GEM)]
  return localLink(pages[languages.find((each) => pages[each]) ?? ''], t('wikipedia', 'Wikipedia'))
}

export function gemLink({ local_pages: pages = {} }: WikiDetails): LocalLink {
  return localLink(pages[GEM], 'Global Energy Monitor')
}

/** Where a feature's picture leads: from its article, there; else as it was. */
export function photoLink(details: WikiDetails, language: string): LocalLink {
  if (!details.article_photo) return {}
  const local = wikipediaLink(details, language)
  if (local.href) return local
  const { local_pages: pages = {}, sitelinks = {} } = details
  const wiki = [language, 'en', ...Object.keys(pages)].find((each) => sitelinks[`${each}wiki`])
  if (!wiki) return {}
  return { href: `https://${wiki}.wikipedia.org/wiki/${encodeURIComponent(sitelinks[`${wiki}wiki`].title)}` }
}

function localLink(page: string | undefined, wiki: string): LocalLink {
  if (!page) return {}
  if (!served.has(page.split('/')[0])) {
    // Started, or given the file, meanwhile: the next card's links are right.
    void checkWiki()
    return {}
  }
  return {
    href: `${withoutSlash(getWikiUrl())}/viewer#${page}`,
    title: t('wiki.local', '{{wiki}} (the copy on this computer)', { wiki }),
    className: 'oim-local-page'
  }
}
