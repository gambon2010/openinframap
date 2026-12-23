// Fork: the Data layers panel, upstream's layer list and key in one. Upstream's
// groups (Infrastructure, Critical sites...) are headings, with a tick box switching
// all their entries (but a group of radio buttons); each of their entries
// (Power, Telecoms...) is a row with its tick box (switching it on or off, through
// upstream's layer switcher) that unfolds to the key sections of what it draws, each
// key row with its own tick box (feature-hider.ts). A key section belongs to the
// entry of the same name, else to the entry whose map layers its rows draw (by the
// entry's layer prefix); any other goes under "Other".
//
// Upstream's list is rebuilt when the map's address changes, so it isn't moved: the
// tick boxes here ask its switcher and are drawn again from it. The key is built
// once: its sections are moved here (their tick boxes keep working), in a body that
// keeps the key's class, where the printed legend reads them (legend.ts keyRows).
import type { Map } from 'maplibre-gl'
import { el } from 'redom'
import { t } from '../core/i18n.ts'
import { readJson, writeJson } from '../core/storage.ts'
import { makePanel } from './panel.ts'
import { HideSpec, StyleLayer, specConditions } from './key/feature-hider.ts'
import { keyRows } from './key/legend.ts'
import './data-layers.css'

/** What the panel needs of upstream's layer switcher (maplibregl-layer-switcher). */
export interface Switcher {
  _layers: (SwitcherLayer | SwitcherGroup)[]
  _visible: string[]
  setVisibility(id: string, visible: boolean): void
  /** Redraws its own list (after reading the address; not after setVisibility). */
  _updateList(): void
}
interface SwitcherLayer {
  id: string
  title: string
  prefix: string
  groupId?: string
}
interface SwitcherGroup {
  title: string
  layers: SwitcherLayer[]
}

const OPEN_KEY = 'oim-data-layers-open'

/** A key section: its heading and its table. */
interface Section {
  title: string
  heading: HTMLElement
  table: HTMLElement
}

/**
 * Which entry each key section belongs to: the entry of the same title; else the
 * one whose prefix starts the most of the map layers its rows draw; else none.
 */
export function assignSections(
  sections: { title: string; specs: HideSpec[] }[],
  entries: SwitcherLayer[],
  styleLayers: StyleLayer[]
): Record<string, string | null> {
  const out: Record<string, string | null> = {}
  for (const section of sections) {
    // The entry of the same name first (Critical sites' entries share their map
    // layers, so the layers can't tell them apart).
    const named = entries.find((e) => e.title.trim().toLowerCase() === section.title.trim().toLowerCase())
    if (named) {
      out[section.title] = named.id
      continue
    }
    const ids = new Set<string>()
    for (const spec of section.specs) for (const id of specConditions(spec, styleLayers).keys()) ids.add(id)
    let best: string | null = null
    let most = 0
    for (const entry of entries) {
      if (!entry.prefix) continue
      const n = [...ids].filter((id) => id.startsWith(entry.prefix)).length
      if (n > most) [best, most] = [entry.id, n]
    }
    out[section.title] = best
  }
  return out
}

/** A group's tick box: ticked when all its entries are on, half when some are. */
export function groupTick(
  entries: SwitcherLayer[],
  visible: string[]
): { checked: boolean; indeterminate: boolean } {
  const on = entries.filter((e) => visible.includes(e.id)).length
  return { checked: on === entries.length, indeterminate: on > 0 && on < entries.length }
}

/** An entry's tick box: ticked when it's on, half when some of its key rows are
 * unticked (part of it shows). */
export function entryTick(on: boolean, rowsShown: boolean[]): { checked: boolean; indeterminate: boolean } {
  return { checked: on, indeterminate: on && rowsShown.some((shown) => !shown) }
}

/** The key's sections (h3 and its table), in order. */
function keySections(pane: HTMLElement): Section[] {
  const out: Section[] = []
  for (const heading of pane.querySelectorAll<HTMLElement>('h3')) {
    const table = heading.nextElementSibling
    if (table?.tagName === 'TABLE')
      out.push({ title: heading.textContent?.trim() ?? '', heading, table: table as HTMLElement })
  }
  return out
}

/** My layers' group (the statuses) above the map's own: switched on and off the most. */
export function yoursFirst<T extends { title: string }>(groups: T[]): T[] {
  const isYours = (group: T) => group.title === t('userlayers.title', 'My layers')
  return [...groups.filter(isYours), ...groups.filter((group) => !isYours(group))]
}

export function buildDataLayers(map: Map, switcher: Switcher, keyPane: HTMLElement) {
  const built = new DataLayersPanel(map, switcher, keyPane)
  return { panel: built.panel, refresh: () => built.refresh() }
}

/** The panel: its groups and entries, each entry's key sections under it, the
 * sections no entry draws under Other; its tick boxes drawn from the switcher. */
class DataLayersPanel {
  readonly panel: HTMLElement
  private readonly entries: SwitcherLayer[]
  private readonly sections: Section[]
  /** Each key section's entry (its id), none for those under Other. */
  private readonly owner: Record<string, string | null>
  /** The rows unfolded (remembered in this browser). */
  private readonly open = new Set(readJson<string[]>(OPEN_KEY, []))
  /** Each entry, its tick box and its key sections' tables (their rows' tick boxes). */
  private readonly boxes: [SwitcherLayer, HTMLInputElement, HTMLElement[]][] = []
  private readonly groupBoxes: [SwitcherGroup, HTMLInputElement][] = []

  constructor(
    map: Map,
    private readonly switcher: Switcher,
    keyPane: HTMLElement
  ) {
    const { panel, body } = makePanel('oim-data-layers', t('data-layers.title', 'Data layers'))
    this.panel = panel
    const groups = yoursFirst(
      switcher._layers.map((item) =>
        'layers' in item ? item : ({ title: '', layers: [item] } as SwitcherGroup)
      )
    )
    this.entries = groups.flatMap((g) => g.layers)
    this.sections = keySections(keyPane)
    this.owner = sectionOwners(map, keyPane, this.sections, this.entries)
    // The key's look and the printed legend's place to read the rows from.
    body.classList.add('oim-key-body')
    moveShowAll(keyPane, panel)
    for (const group of groups) {
      body.append(
        ...(group.title ? [this.groupHeading(group)] : []),
        ...group.layers.map((e) => this.entryRow(e))
      )
    }
    body.append(...this.otherSections())
    // The old key pane is empty now: the legend reads this one.
    keyPane.classList.remove('oim-key-body')
    this.refresh()
    followChanges(switcher, () => this.refresh())
  }

  /** The tick boxes from upstream's switcher (the address may have changed it). */
  refresh() {
    const visible = this.switcher._visible
    for (const [entry, box, tables] of this.boxes) {
      const rows = tables.flatMap((table) => [
        ...table.querySelectorAll<HTMLInputElement>('input.oim-key-toggle')
      ])
      Object.assign(
        box,
        entryTick(
          visible.includes(entry.id),
          rows.map((row) => row.checked)
        )
      )
    }
    for (const [group, box] of this.groupBoxes) Object.assign(box, groupTick(group.layers, visible))
  }

  /** A group's heading, with a tick box for all its entries (not for radio buttons:
   * only one of them can be on). */
  private groupHeading(group: SwitcherGroup): HTMLElement {
    if (group.layers.some((e) => e.groupId)) return el('h3.oim-dl-group', group.title)
    const box = el('input', { type: 'checkbox' }) as HTMLInputElement
    box.onchange = () => {
      // Read first: each switch redraws the tick boxes (followChanges), this one too.
      const on = box.checked
      for (const entry of group.layers) this.switcher.setVisibility(entry.id, on)
      this.refresh()
    }
    this.groupBoxes.push([group, box])
    return el('h3.oim-dl-group', el('label.oim-dl-label', box, ` ${group.title}`))
  }

  /** An entry: its tick box (a radio button in a choice of one), unfolding to its key
   * sections. */
  private entryRow(entry: SwitcherLayer): HTMLElement {
    const box = el('input', {
      type: entry.groupId ? 'radio' : 'checkbox',
      name: entry.groupId ?? undefined
    }) as HTMLInputElement
    box.onchange = () => this.switchEntry(entry, box.checked)
    const mine = this.sections.filter((s) => this.owner[s.title] === entry.id)
    const tables = mine.map((s) => s.table)
    this.boxes.push([entry, box, tables])
    for (const table of tables) table.addEventListener('change', (event) => this.keyRowChanged(entry, event))
    return this.foldable(
      entry.id,
      el('label.oim-dl-label', box, ` ${entry.title}`),
      mine.flatMap((s) => [s.heading, s.table])
    )
  }

  /** An entry ticked or unticked; in a choice of one, the others off first (as
   * upstream's list does). `on` read before: each switch redraws the tick boxes. */
  private switchEntry(entry: SwitcherLayer, on: boolean) {
    if (entry.groupId)
      for (const other of this.entries)
        if (other.groupId === entry.groupId) this.switcher.setVisibility(other.id, false)
    this.switcher.setVisibility(entry.id, on)
    this.refresh()
  }

  /** A key row ticked under an entry that's off: it's to be seen, so the entry on. */
  private keyRowChanged(entry: SwitcherLayer, event: Event) {
    const row = event.target as HTMLInputElement
    if (row.checked && !this.switcher._visible.includes(entry.id)) this.switcher.setVisibility(entry.id, true)
    this.refresh()
  }

  /** The key sections no entry draws, under "Other" (nothing if none). */
  private otherSections(): HTMLElement[] {
    const loose = this.sections.filter((s) => !this.owner[s.title])
    if (!loose.length) return []
    return [
      el('h3.oim-dl-group', t('data-layers.other', 'Other')),
      ...loose.map((s) =>
        this.foldable(`key:${s.title}`, el('span.oim-dl-label', s.title), [s.heading, s.table])
      )
    ]
  }

  /** A row that unfolds (its caret) to what's under it. */
  private foldable(key: string, head: HTMLElement, inside: HTMLElement[]): HTMLElement {
    const caret = el('button.oim-dl-caret', { type: 'button', 'aria-expanded': 'false' })
    const under = el('.oim-dl-sections', inside)
    const draw = () => {
      const on = this.open.has(key)
      caret.textContent = on ? '▾' : '▸'
      caret.setAttribute('aria-expanded', String(on))
      under.hidden = !on
    }
    caret.onclick = () => {
      if (this.open.has(key)) this.open.delete(key)
      else this.open.add(key)
      writeJson(OPEN_KEY, [...this.open])
      draw()
    }
    draw()
    return el(
      '.oim-dl-entry',
      el('.oim-dl-head', inside.length ? caret : el('span.oim-dl-caret'), head),
      under
    )
  }
}

/** Which entry each of the key's sections goes under (assignSections), from the map
 * layers its rows draw. */
function sectionOwners(
  map: Map,
  keyPane: HTMLElement,
  sections: Section[],
  entries: SwitcherLayer[]
): Record<string, string | null> {
  const rows = keyRows(keyPane)
  const styleLayers = (map.getStyle()?.layers ?? []) as unknown as StyleLayer[]
  const specs = sections.map((s) => ({
    title: s.title,
    specs: rows.filter((r) => r.section === s.title).map((r) => r.spec)
  }))
  return assignSections(specs, entries, styleLayers)
}

/** The key's "Show all" into the panel's title bar (it unticks nothing, so it works
 * wherever the rows are). */
function moveShowAll(keyPane: HTMLElement, panel: HTMLElement) {
  const showAll = keyPane.parentElement?.querySelector('.oim-key-show-all')
  const header = panel.querySelector('.oim-panel-header')
  if (showAll && header) header.insertBefore(showAll, header.querySelector('.oim-panel-button'))
}

/** Calls `changed` after every change of the switcher's entries, whoever made it (the
 * 3D view, search, the roads, the address): an entry switched (`setVisibility`), or
 * the entries read again from the address (it then redraws its own list). */
export function followChanges(switcher: Switcher, changed: () => void) {
  const setVisibility = switcher.setVisibility.bind(switcher)
  switcher.setVisibility = (id, visible) => {
    setVisibility(id, visible)
    changed()
  }
  const redrawList = switcher._updateList.bind(switcher)
  switcher._updateList = () => {
    redrawList()
    changed()
  }
}
