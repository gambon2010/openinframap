// Fork: the catalogue of MIL-STD-2525C symbols and tactical graphics (made by
// scripts/make_symbol_catalog.py), as the picker offers it (ui/palette.tsx): one entry
// per type (a graphic's two versions are one: offeredAs), found by name or category.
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

/**
 * The entry a graphic is offered as: a graphic with two versions (graphics/
 * variants.ts: Block as a task or an obstacle, an arrow as an axis or a direction)
 * is one row, its first version; the card switches between them.
 */
export function offeredAs(entry: Entry): Entry {
  const versions = entry[3] ? variantsOf(entry[0]) : null
  if (!versions || versions.index === 0) return entry
  return BY_KEY.get(versions.variants.keys[0]) ?? entry
}

/** Entries of the mode (in a category, if given), matching every word of the query;
 * a graphic's second version is found by its name too, as its first (offeredAs). */
export function searchCatalogue(query: string, mode: PaletteMode, category?: string): Entry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const cat = category ? CATEGORIES.find((c) => c.mode === mode && c.label === category) : undefined
  const out: Entry[] = []
  const seen = new Set<string>()
  for (const g of catalogue.groups) {
    if (cat && !cat.groups.includes(g.name)) continue
    for (const entry of g.symbols as Entry[]) {
      if ((mode === 'graphics') !== Boolean(entry[3])) continue
      if (cat?.test && !cat.test(entry)) continue
      const name = entry[1].toLowerCase()
      if (!words.every((w) => name.includes(w))) continue
      const offered = offeredAs(entry)
      if (seen.has(offered[0])) continue
      seen.add(offered[0])
      out.push(offered)
    }
  }
  return out
}

/** The categories of a mode that have entries. */
export function categoriesFor(mode: PaletteMode): string[] {
  return CATEGORIES.filter((c) => c.mode === mode && searchCatalogue('', mode, c.label).length).map(
    (c) => c.label
  )
}

/** The entries of these codes (your favourites, the last used) in a mode, each type
 * once (both versions of a graphic may have been starred or used). */
export function entriesOf(codes: string[], mode: PaletteMode): Entry[] {
  const offered = new Map<string, Entry>()
  for (const code of codes) {
    const entry = entryOf(code)
    if (!entry || (mode === 'graphics') !== Boolean(entry[3])) continue
    const as = offeredAs(entry)
    offered.set(as[0], as)
  }
  return [...offered.values()]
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
