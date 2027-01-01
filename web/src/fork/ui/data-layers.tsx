// Fork: the Data layers panel, upstream's layer list and key in one. Upstream's
// groups (Infrastructure, Critical sites...) are headings, with a tick box switching
// all their entries (but a group of radio buttons); each of their entries
// (Power, Telecoms...) is a row with its tick box (switching it on or off, through
// upstream's layer switcher) that unfolds to the key sections of what it draws, each
// key row with its own tick box (key/feature-hider.ts). A key section belongs to the
// entry of the same name, else to the entry whose map layers its rows draw (by the
// entry's layer prefix); any other goes under "Other".
import { type ReactNode, useMemo, useState } from 'react'
import clsx from 'clsx'
import type { Map } from 'maplibre-gl'
import { Changes, type Changing } from '../core/changes.ts'
import { t } from '../core/i18n.ts'
import { readJson, writeJson } from '../core/storage.ts'
import { type HideSpec, type StyleLayer, specConditions } from './key/feature-hider.ts'
import { type KeyLine, type KeyPart, mapKey } from './key/key-data.tsx'
import { Panel } from './panel.tsx'
import { useChanges } from './react/use-changes.ts'
import { type Tick, TickBox } from './tick-box.tsx'
import './data-layers.css'
import './key/key.css'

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
export function groupTick(entries: SwitcherLayer[], visible: string[]): Tick {
  const on = entries.filter((e) => visible.includes(e.id)).length
  return { checked: on === entries.length, indeterminate: on > 0 && on < entries.length }
}

/** An entry's tick box: ticked when it's on, half when some of its key rows are
 * unticked (part of it shows). */
export function entryTick(on: boolean, rowsShown: boolean[]): Tick {
  return { checked: on, indeterminate: on && rowsShown.some((shown) => !shown) }
}

/** My layers' group (the statuses) above the map's own: switched on and off the most. */
export function yoursFirst<T extends { title: string }>(groups: T[]): T[] {
  const isYours = (group: T) => group.title === t('userlayers.title', 'My layers')
  return [...groups.filter(isYours), ...groups.filter((group) => !isYours(group))]
}

interface DataLayersProps {
  map: Map
  switcher: Switcher
  /** Each change of the switcher's entries (switcherChanges). */
  switched: Changing
  onClose: () => void
}

export function DataLayers({ map, switcher, switched, onClose }: DataLayersProps) {
  useChanges(switched)
  useChanges(mapKey)
  const [styleLayers] = useState(() => (map.getStyle()?.layers ?? []) as unknown as StyleLayer[])
  const parts = mapKey.parts
  const [groups] = useState(() => yoursFirst(switcher._layers.map(asGroup)))
  const owners = useMemo(() => sectionOwners(parts, groups, styleLayers), [parts, groups, styleLayers])
  const loose = parts.filter((part) => !owners[part.title])
  return (
    <Panel
      className="oim-data-layers"
      bodyClass="oim-key-body"
      title={t('data-layers.title', 'Data layers')}
      actions={<ShowAll />}
      onClose={onClose}
    >
      {groups.map((group) => (
        <Group key={group.title} group={group} switcher={switcher}>
          {group.layers.map((entry) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              switcher={switcher}
              parts={parts.filter((part) => owners[part.title] === entry.id)}
            />
          ))}
        </Group>
      ))}
      {loose.length > 0 && (
        <>
          <h3 className="oim-dl-group">{t('data-layers.other', 'Other')}</h3>
          {loose.map((part) => (
            <Foldable
              key={part.title}
              id={`key:${part.title}`}
              head={<span className="oim-dl-label">{part.title}</span>}
              parts={[part]}
            />
          ))}
        </>
      )}
    </Panel>
  )
}

/** An entry outside any group: a group of its own, without a heading. */
function asGroup(item: SwitcherLayer | SwitcherGroup): SwitcherGroup {
  return 'layers' in item ? item : { title: '', layers: [item] }
}

/** Which entry each of the key's sections goes under (assignSections), from the map
 * layers its rows draw. */
function sectionOwners(parts: KeyPart[], groups: SwitcherGroup[], styleLayers: StyleLayer[]) {
  const sections = parts.map((part) => ({
    title: part.title,
    specs: part.lines.flatMap((line) => line.hides ?? [])
  }))
  const entries = groups.flatMap((group) => group.layers)
  return assignSections(sections, entries, styleLayers)
}

/** Ticks every row of the key (it unticks nothing). */
function ShowAll() {
  return (
    <button
      type="button"
      className="oim-key-show-all"
      title={t('key.show-all-title', 'Show everything hidden from the key')}
      onClick={() => mapKey.hider?.showAll()}
    >
      {t('key.show-all', 'Show all')}
    </button>
  )
}

interface GroupProps {
  group: SwitcherGroup
  switcher: Switcher
  children: ReactNode
}

/** A group: its heading, with a tick box for all its entries (not for radio buttons:
 * only one of them can be on), then its entries. */
function Group({ group, switcher, children }: GroupProps) {
  const isChoice = group.layers.some((entry) => entry.groupId)
  const switchAll = (on: boolean) => {
    for (const entry of group.layers) switcher.setVisibility(entry.id, on)
  }
  return (
    <>
      {group.title && (
        <h3 className="oim-dl-group">
          {isChoice ? (
            group.title
          ) : (
            <label className="oim-dl-label">
              <TickBox tick={groupTick(group.layers, switcher._visible)} onTick={switchAll} />
              {group.title}
            </label>
          )}
        </h3>
      )}
      {children}
    </>
  )
}

interface EntryRowProps {
  entry: SwitcherLayer
  switcher: Switcher
  /** The key sections of what it draws. */
  parts: KeyPart[]
}

/** An entry: its tick box (a radio button in a choice of one), unfolding to its key
 * sections. */
function EntryRow({ entry, switcher, parts }: EntryRowProps) {
  const on = switcher._visible.includes(entry.id)
  const rowsShown = parts.flatMap((part) => part.lines.flatMap((line) => (line.hides ? isShown(line) : [])))
  // A key row ticked under an entry that's off: it's to be seen, so the entry on.
  const rowTicked = (shown: boolean) => {
    if (shown && !on) switcher.setVisibility(entry.id, true)
  }
  const head = (
    <label className="oim-dl-label">
      {entry.groupId ? (
        <input type="radio" name={entry.groupId} checked={on} onChange={() => chooseEntry(switcher, entry)} />
      ) : (
        <TickBox
          tick={entryTick(on, rowsShown)}
          onTick={(ticked) => switcher.setVisibility(entry.id, ticked)}
        />
      )}
      {entry.title}
    </label>
  )
  return <Foldable id={entry.id} head={head} parts={parts} onRowTicked={rowTicked} />
}

/** In a choice of one, the others off first (as upstream's list does). */
function chooseEntry(switcher: Switcher, entry: SwitcherLayer) {
  const entries = switcher._layers.flatMap((item) => asGroup(item).layers)
  for (const other of entries)
    if (other.groupId === entry.groupId && other !== entry) switcher.setVisibility(other.id, false)
  switcher.setVisibility(entry.id, true)
}

interface FoldableProps {
  /** What it's remembered by, unfolded or not (in this browser). */
  id: string
  head: ReactNode
  parts: KeyPart[]
  onRowTicked?: (shown: boolean) => void
}

/** A row that unfolds (its caret) to key sections. */
function Foldable({ id, head, parts, onRowTicked }: FoldableProps) {
  const [open, setOpen] = useState(() => openRows().includes(id))
  const toggle = () => {
    const others = openRows().filter((row) => row !== id)
    writeJson(OPEN_KEY, open ? others : [...others, id])
    setOpen(!open)
  }
  return (
    <div className="oim-dl-entry">
      <div className="oim-dl-head">
        {parts.length ? (
          <button type="button" className="oim-dl-caret" aria-expanded={open} onClick={toggle}>
            {open ? '▾' : '▸'}
          </button>
        ) : (
          <span className="oim-dl-caret" />
        )}
        {head}
      </div>
      {open && parts.length > 0 && (
        <div className="oim-dl-sections">
          {parts.map((part) => (
            <KeySectionTable key={part.title} part={part} onRowTicked={onRowTicked} />
          ))}
        </div>
      )}
    </div>
  )
}

function openRows(): string[] {
  return readJson<string[]>(OPEN_KEY, [])
}

function isShown(line: KeyLine): boolean {
  return !line.hides || !mapKey.hider?.isHidden(line.hides)
}

interface KeySectionTableProps {
  part: KeyPart
  onRowTicked?: (shown: boolean) => void
}

/** A key section: its heading and its rows. */
function KeySectionTable({ part, onRowTicked }: KeySectionTableProps) {
  const tick = (spec: HideSpec, shown: boolean) => {
    mapKey.hider?.setHidden(spec, !shown)
    onRowTicked?.(shown)
  }
  return (
    <>
      <h3>{part.title}</h3>
      {part.filter}
      <table>
        <tbody>
          {part.lines.map((line, at) => (
            <KeyLineRow key={at} line={line} onTick={tick} />
          ))}
        </tbody>
      </table>
    </>
  )
}

interface KeyLineRowProps {
  line: KeyLine
  onTick: (spec: HideSpec, shown: boolean) => void
}

function KeyLineRow({ line, onTick }: KeyLineRowProps) {
  const { hides } = line
  const shown = isShown(line)
  return (
    <tr className={clsx(!shown && 'oim-key-row-hidden')}>
      <td>{line.label}</td>
      <td>{line.swatch}</td>
      <td>
        {hides && (
          <input
            type="checkbox"
            className="oim-key-toggle"
            title={t('key.toggle', 'Show on the map')}
            checked={shown}
            onChange={(event) => onTick(hides, event.target.checked)}
          />
        )}
      </td>
    </tr>
  )
}

/** Every change of the switcher's entries, whoever made it (the 3D view, search, the
 * roads, the address): an entry switched (`setVisibility`), or the entries read again
 * from the address (it then redraws its own list). */
export function switcherChanges(switcher: Switcher): Changing {
  const changes = new Changes()
  const setVisibility = switcher.setVisibility.bind(switcher)
  switcher.setVisibility = (id, visible) => {
    setVisibility(id, visible)
    changes.notify()
  }
  const redrawList = switcher._updateList.bind(switcher)
  switcher._updateList = () => {
    redrawList()
    changes.notify()
  }
  return changes
}
