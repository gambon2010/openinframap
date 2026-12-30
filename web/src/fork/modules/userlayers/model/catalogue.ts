// Fork: the catalogue of MIL-STD-2525C symbols and tactical graphics (made by
// scripts/make_symbol_catalog.py), as the picker offers it (ui/palette.tsx): one entry
// per type (a graphic's two versions share one: rowsOf), found by name or category.
import { graphicsLibrary, pointCount, standardName } from '../graphics/graphics.ts'
import { graphicKey } from '../graphics/labels.ts'
import { variantsOf } from '../graphics/variants.ts'
import { CATEGORIES } from './catalogue.constants.ts'
import type { Entry, PaletteMode } from './catalogue.types.ts'
import catalogue from './symbols-2525c.json'

/** A catalogue code (with * for identity and status) made concrete. */
export function concreteSidc(code: string, affiliation: string, status: string): string {
  const chars = code.split('')
  if (chars[1] === '*') chars[1] = affiliation
  if (chars[3] === '*') chars[3] = status
  return chars.join('')
}

/** The catalogue code a concrete code comes from (identity and status as *). */
export function catalogueCode(sidc: string): string {
  return sidc[0] + '*' + sidc[2] + '*' + sidc.slice(4, 10)
}

const BY_CODE = new Map<string, Entry>()
// Graphics by their key (graphicKey), for their versions (variants.ts).
const BY_KEY = new Map<string, Entry>()
for (const group of catalogue.groups) {
  for (const entry of group.symbols as Entry[]) {
    BY_CODE.set(catalogueCode(entry[0]), entry)
    if (entry[3]) BY_KEY.set(graphicKey(entry[0]), entry)
  }
}

/** The catalogue entry of a concrete code. */
export function entryOf(sidc: string): Entry | undefined {
  return BY_CODE.get(catalogueCode(sidc))
}

/** A symbol's or graphic's name: the catalogue's, else the standard's (a type the
 * picker no longer offers, an imported code). */
export function symbolName(sidc: string): string | undefined {
  return entryOf(sidc)?.[1] ?? standardName(sidc) ?? undefined
}

/** A graphic's two versions (graphics/variants.ts: Block as a task or an obstacle, an
 * arrow as an axis or a direction); null for anything else. */
export function versionsOf([code, , , geometry]: Entry): [Entry, Entry] | null {
  const versions = geometry ? variantsOf(code) : null
  if (!versions) return null
  const [first, second] = versions.variants.keys.map((key) => BY_KEY.get(key))
  return first && second ? [first, second] : null
}

/** What a graphic's two versions are both called: "Block", for "Block (obstacle)". */
export function sharedName([, name]: Entry): string {
  return name.replace(/ \([^)]*\)$/, '')
}

/** The code a row is starred by: one star for a graphic's two versions. */
export function rowCode(entry: Entry): string {
  return versionsOf(entry)?.[0][0] ?? entry[0]
}

/** One row per type: of a graphic's versions among `entries`, the one used last (first
 * in `recent`, codes), else the first. */
function rowsOf(entries: Entry[], recent: string[]): Entry[] {
  const rows = new Map<string, Entry>()
  const lastUsed = ([code]: Entry) => {
    const place = recent.indexOf(code)
    return place < 0 ? Infinity : place
  }
  for (const entry of entries) {
    const row = rowCode(entry)
    const other = rows.get(row)
    if (!other || lastUsed(entry) < lastUsed(other)) rows.set(row, entry)
  }
  return [...rows.values()]
}

/** The rows of the mode (in a category, if given) matching every word of the query. Of a
 * graphic's versions, one that matches: the obstacle in Obstacles, or for "obstacle". */
export function searchCatalogue(
  query: string,
  mode: PaletteMode,
  category?: string,
  recent: string[] = []
): Entry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const cat = category ? CATEGORIES.find((c) => c.mode === mode && c.label === category) : undefined
  const matches = (entry: Entry) =>
    (mode === 'graphics') === Boolean(entry[3]) &&
    (!cat?.test || cat.test(entry)) &&
    words.every((word) => entry[1].toLowerCase().includes(word))
  const found = catalogue.groups
    .filter((group) => !cat || cat.groups.includes(group.name))
    .flatMap((group) => (group.symbols as Entry[]).filter(matches))
  return rowsOf(found, recent)
}

/** The categories of a mode that have entries. */
export function categoriesFor(mode: PaletteMode): string[] {
  return CATEGORIES.filter((c) => c.mode === mode && searchCatalogue('', mode, c.label).length).map(
    (c) => c.label
  )
}

/** The rows of these codes (your favourites, the last used) in a mode. */
export function entriesOf(codes: string[], mode: PaletteMode, recent: string[]): Entry[] {
  const entries = codes
    .map(entryOf)
    .filter((entry): entry is Entry => !!entry && (mode === 'graphics') === Boolean(entry[3]))
  return rowsOf(
    entries.flatMap((entry) => versionsOf(entry) ?? [entry]),
    recent
  )
}

let drawable: Promise<Set<string>> | undefined

/** The codes of the graphics the renderer can draw (a few catalogue entries are only
 * headings); worked out once. */
export function drawableGraphics(): Promise<Set<string>> {
  return (drawable ??= graphicsLibrary().then((library) => {
    // Every graphic in the catalogue (not a search: that leaves out second versions).
    const graphics = catalogue.groups.flatMap((g) => g.symbols as Entry[]).filter((entry) => entry[3])
    const canBeDrawn = ([code]: Entry) => pointCount(library, concreteSidc(code, 'F', 'P'))
    return new Set(graphics.filter(canBeDrawn).map(([code]) => code))
  }))
}
