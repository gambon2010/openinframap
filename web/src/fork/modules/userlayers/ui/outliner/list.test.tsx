// What My layers' list draws and does, through its outside only (the list, clicks,
// right-click menus, renaming, drag and drop), on a real store.
import { act, createEvent, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { Store } from '../../state/store.ts'
import { Changes } from '../../../../core/changes.ts'
import { useChanges } from '../../../../ui/react/use-changes.ts'
import { FooterButtons } from './footer.tsx'
import { OutlinerList } from './index.tsx'
import { newFolder } from './editing.ts'
import { Outliner } from './outliner.ts'
import type { OutlinerActions } from './types.ts'
import { closeContextMenu } from '../../../../ui/context-menu.tsx'
import { ITEMS_SHOWN } from './constants.ts'

const point = (x = 0): GeoJSON.Point => ({ type: 'Point', coordinates: [x, 0] })
const line: GeoJSON.LineString = {
  type: 'LineString',
  coordinates: [
    [0, 0],
    [1, 1]
  ]
}

let store: Store
let outliner: Outliner
let list: HTMLElement
let footer: HTMLElement
const updates = new Changes()
let actions: OutlinerActions & { selected: string[] }

/** What a row says: its own text (not its picture's or buttons'), and its state. */
function rowText(row: Element): string {
  const parts: string[] = []
  for (const child of row.children) {
    if (child.matches('button, .oim-ul-thumb, ul')) continue
    const text = child.textContent?.trim()
    if (text) parts.push(text)
  }
  const flags = [
    row.classList.contains('active') ? 'active' : '',
    row.classList.contains('oim-on') ? 'selected' : '',
    row.getAttribute('aria-expanded') === 'false' ? 'closed' : ''
  ].filter(Boolean)
  return parts.join(' | ') + (flags.length ? `  [${flags.join(', ')}]` : '')
}

/** The list as lines, indented by depth. */
function describeList(): string[] {
  const lines: string[] = []
  const walk = (list: Element, depth: number) => {
    for (const li of list.children) {
      const header = li.querySelector(':scope > .oim-ul-folder-row, :scope > .oim-ul-layer-row')
      const hidden = li.classList.contains('hidden') ? '  [hidden]' : ''
      lines.push(
        '  '.repeat(depth) + (header ? rowText(header) + hidden : rowText(li) || li.textContent?.trim())
      )
      for (const sub of li.querySelectorAll(':scope > ul')) walk(sub, depth + 1)
    }
  }
  const tree = list.querySelector('.oim-ul-tree')
  if (tree) walk(tree, 0)
  else lines.push(list.textContent?.trim() ?? '')
  return lines
}

function footerTitles(): string[] {
  return [...footer.querySelectorAll('button')].map((b) => b.title || b.textContent || '')
}

/** The right-click menu of a row: its entries' text. */
function menuOf(row: Element): string[] {
  fireEvent.contextMenu(row)
  const menu = document.querySelector('.oim-context-menu')
  const entries = [...(menu?.querySelectorAll('h4, button, summary, hr') ?? [])].map((e) =>
    e.tagName === 'HR' ? '---' : (e.textContent?.trim() ?? '')
  )
  act(() => closeContextMenu())
  return entries
}

function rowNamed(name: string): HTMLElement {
  const row = [...list.querySelectorAll<HTMLElement>('.oim-ul-layer-row, .oim-ul-folder-row')].find((r) =>
    r.textContent?.includes(name)
  )
  if (!row) throw new Error(`no row ${name}`)
  return row
}

function itemNamed(name: string): HTMLElement {
  const row = [...list.querySelectorAll<HTMLElement>('.oim-ul-item')].find((r) =>
    r.textContent?.includes(name)
  )
  if (!row) throw new Error(`no item ${name}`)
  return row
}

/** A drag carrying an item or a layer, dropped on a row (`clientY`: where on it; the
 * rows are at 0, without a height, here). */
function drop(row: HTMLElement, type: 'item' | 'layer', id: string, clientY = 1) {
  const data = { [`application/x-oim-${type}`]: id }
  const dataTransfer = { types: Object.keys(data), getData: (each: string) => data[each] ?? '' }
  for (const kind of ['dragOver', 'drop'] as const) {
    const event = createEvent[kind](row)
    Object.defineProperties(event, { dataTransfer: { value: dataTransfer }, clientY: { value: clientY } })
    fireEvent(row, event)
  }
}

/** The list and its buttons, drawn again at each update, as the sidebar does. */
function Shown() {
  useChanges(updates)
  return (
    <>
      <OutlinerList list={outliner} />
      <div data-testid="footer">
        <FooterButtons list={outliner} />
      </div>
    </>
  )
}

const draw = () => act(() => updates.notify())

beforeEach(() => {
  localStorage.clear()
  // Folders and order are saved to the server as they change: it accepts them.
  vi.stubGlobal('fetch', async () => new Response('{}'))
  store = new Store()
  actions = {
    selected: [],
    update: () => updates.notify(),
    select: vi.fn((f, add) => (actions.selected = add ? [...actions.selected, f.id] : [f.id])),
    selectMore: vi.fn((ids: string[]) => (actions.selected = [...actions.selected, ...ids])),
    selection: () => actions.selected,
    newLayer: vi.fn(),
    exportLayers: vi.fn(),
    importFile: vi.fn(),
    zoomToLayer: vi.fn(),
    reordered: vi.fn(),
    itemMenu: () => [{ label: 'Rename', run: () => {} }],
    mapScale: () => 24_000
  }
  outliner = new Outliner(store, actions)
  store.onChange(() => updates.notify())
  const { container } = render(<Shown />)
  list = container
  footer = screen.getByTestId('footer')
})

/** Layers in a folder and not, one shared to view only, one hidden, one empty. */
function makeSampleLayers() {
  const units = store.createLayer('Units', 'Ops')
  store.addFeature(units, point(1), { kind: 'symbol', sidc: 'SFGPUCI----F---', modifiers: { T: '2nd Bn' } })
  store.addFeature(units, point(2), { kind: 'symbol', sidc: 'SHGPUCI--------', modifiers: { T: '45th Bn' } })
  store.addFeature(units, line, { kind: 'drawing', name: 'Route' })
  store.addFeature(units, point(3), { kind: 'marker', name: 'Bridge' })
  const plans = store.createLayer('Plans', 'Ops')
  store.addFeature(plans, point(4), { kind: 'marker', name: 'Depot' })
  const shared = store.createLayer('Theirs')
  const theirs = store.layers.get(shared)!
  theirs.access = 'view'
  theirs.owner = 'Alice'
  const hidden = store.createLayer('Hidden one')
  store.setHidden(hidden, true)
  store.createLayer('Empty')
  store.setActive(units)
  return { units, plans, shared, hidden }
}

/** What a change to the store gives, once the list has followed it. */
function changed<T>(change: () => T): T {
  let made!: T
  act(() => {
    made = change()
  })
  return made
}

const sampleLayers = () => changed(makeSampleLayers)
const expand = (layerId: string) =>
  act(() => outliner.change(() => store.personal.toggle('expanded', layerId, true)))
const nameField = () => list.querySelector<HTMLInputElement>('input.oim-ul-rename')
const labelOf = (row: HTMLElement) =>
  row.querySelector('.oim-ul-layer-label, .oim-ul-folder-label') as HTMLElement
const layerNames = () => [...store.layers.values()].map((layer) => layer.name)

describe('what the list shows', () => {
  test('nothing yet', () => {
    expect(describeList().join('\n')).toMatch(/No layer yet/)
    expect(footerTitles()).toEqual([
      'New layer',
      'A folder to drag layers into',
      expect.stringMatching(/Import/)
    ])
  })

  test('folders, layers, groups and items', () => {
    const { units } = sampleLayers()
    expand(units)
    expect(describeList()).toMatchSnapshot()
    expect(footerTitles()).toMatchSnapshot()
  })

  test('a search shows what matches, every group open', async () => {
    sampleLayers()
    await userEvent.type(screen.getByRole('searchbox'), 'bridge')
    expect(describeList()).toMatchSnapshot()
    await userEvent.type(screen.getByRole('searchbox'), ' of sighs')
    expect(describeList()).toEqual([expect.stringMatching(/Nothing matches/)])
  })

  test('a filter: only what it keeps, said on its button', async () => {
    sampleLayers()
    await userEvent.click(screen.getByRole('button', { name: 'Filter' }))
    await userEvent.click(screen.getByRole('button', { name: 'Hostile' }))
    expect(list.querySelectorAll('.oim-ul-item')).toHaveLength(1)
    expect(itemNamed('45th Bn')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Filter (1)' }).getAttribute('aria-expanded')).toBe('true')
  })

  test('a long layer shows its first items, then "Show the other…"', async () => {
    const big = changed(() => {
      const id = store.createLayer('Big')
      for (let i = 0; i < ITEMS_SHOWN + 3; i++)
        store.addFeature(id, point(i), { kind: 'marker', name: `M${i}` })
      return id
    })
    expand(big)
    expect(list.querySelectorAll('.oim-ul-item')).toHaveLength(ITEMS_SHOWN)
    const more = list.querySelector('.oim-ul-more button')!
    expect(more.textContent).toMatch(/3/)
    await userEvent.click(more)
    expect(list.querySelectorAll('.oim-ul-item')).toHaveLength(ITEMS_SHOWN + 3)
  })
})

describe('clicks', () => {
  test('a layer row opens and closes; a group folds', async () => {
    const { units } = sampleLayers()
    await userEvent.click(rowNamed('Units'))
    expect(store.personal.data.expanded).toContain(units)
    const group = () => list.querySelector('.oim-ul-item-group')!
    await userEvent.click(group())
    expect(group().getAttribute('aria-expanded')).toBe('false')
    await userEvent.click(rowNamed('Units'))
    expect(store.personal.data.expanded).not.toContain(units)
  })

  test('items: click selects, Ctrl-click adds, Shift-click a range', () => {
    const { units } = sampleLayers()
    expand(units)
    fireEvent.click(itemNamed('Route'))
    expect(actions.select).toHaveBeenLastCalledWith(
      expect.objectContaining({ properties: expect.objectContaining({ name: 'Route' }) }),
      false
    )
    fireEvent.click(itemNamed('Bridge'), { ctrlKey: true })
    expect(actions.select).toHaveBeenLastCalledWith(expect.anything(), true)
    // From the last one clicked (Bridge) up to the first: all of them.
    fireEvent.click(list.querySelector('.oim-ul-item')!, { shiftKey: true })
    const [ids] = vi.mocked(actions.selectMore).mock.calls[0]
    expect(ids.map((id) => store.layers.get(units)!.features.get(id)!.properties)).toEqual([
      expect.objectContaining({ modifiers: { T: '2nd Bn' } }),
      expect.objectContaining({ modifiers: { T: '45th Bn' } }),
      expect.objectContaining({ name: 'Route' }),
      expect.objectContaining({ name: 'Bridge' })
    ])
  })

  test('with the keyboard: Enter opens a layer, Shift+F10 its menu', () => {
    const { units } = sampleLayers()
    rowNamed('Units').focus()
    fireEvent.keyDown(rowNamed('Units'), { key: 'Enter' })
    expect(store.personal.data.expanded).toContain(units)
    fireEvent.keyDown(rowNamed('Units'), { key: 'F10', shiftKey: true })
    expect(screen.getByRole('menu')).toBeDefined()
    act(() => closeContextMenu())
  })

  test("a layer's eye hides it, without opening it; a folder's, all its layers", async () => {
    const { units, plans } = sampleLayers()
    await userEvent.click(rowNamed('Units').querySelector('button')!)
    expect(store.hidden.has(units)).toBe(true)
    expect(store.personal.data.expanded).not.toContain(units)
    await userEvent.click(rowNamed('Ops').querySelector('button')!)
    expect(store.hidden.has(units) && store.hidden.has(plans)).toBe(true)
  })

  test('the footer buttons ask for a new layer, an import; + Folder makes one', async () => {
    // (With no layer at all, the list says so instead of showing folders.)
    act(() => void store.createLayer('One'))
    const [layer, folder, importButton] = footer.querySelectorAll('button')
    await userEvent.click(layer)
    expect(actions.newLayer).toHaveBeenCalled()
    await userEvent.click(importButton)
    expect(actions.importFile).toHaveBeenCalled()
    await userEvent.click(folder)
    expect(nameField()).not.toBeNull()
  })
})

describe('renaming in place', () => {
  test('double-click, type, Enter: renamed, the row has the focus; Escape: as it was', async () => {
    sampleLayers()
    await userEvent.dblClick(labelOf(rowNamed('Plans')))
    expect(document.activeElement).toBe(nameField())
    // Its name is selected: typing replaces it.
    await userEvent.keyboard('Plans B{Enter}')
    expect(layerNames()).toContain('Plans B')
    expect(document.activeElement).toBe(rowNamed('Plans B'))
    await userEvent.dblClick(labelOf(rowNamed('Plans B')))
    await userEvent.keyboard('Nope{Escape}')
    expect(nameField()).toBeNull()
    expect(layerNames()).toContain('Plans B')
  })

  test('left for something else: the name typed is kept', async () => {
    sampleLayers()
    await userEvent.dblClick(labelOf(rowNamed('Plans')))
    await userEvent.keyboard('Plans C')
    await userEvent.click(screen.getByRole('searchbox'))
    expect(layerNames()).toContain('Plans C')
  })

  test('another change meanwhile (a live update): what is typed stays', async () => {
    sampleLayers()
    await userEvent.dblClick(labelOf(rowNamed('Plans')))
    await userEvent.keyboard('Half ty')
    draw()
    expect(nameField()!.value).toBe('Half ty')
    expect(document.activeElement).toBe(nameField())
  })

  test('a folder renamed takes its layers with it', async () => {
    const { units, plans } = sampleLayers()
    act(() => outliner.startEditing('folder', 'Ops'))
    await userEvent.keyboard('Operations{Enter}')
    for (const id of [units, plans]) expect(store.personal.folderOf(store.layers.get(id)!)).toBe('Operations')
  })

  test('a new folder: empty, its name ready to type', async () => {
    act(() => void store.createLayer('One'))
    act(() => newFolder(outliner))
    expect(nameField()!.value).toBe('New folder')
    await userEvent.keyboard('Later{Enter}')
    expect(describeList().join('\n')).toMatch(/Later/)
  })
})

describe('right-click menus', () => {
  const choose = async (row: HTMLElement, entry: RegExp) => {
    fireEvent.contextMenu(row)
    await userEvent.click(screen.getByRole('button', { name: entry }))
  }

  test("yours, someone else's to view, a folder's", () => {
    sampleLayers()
    expect(menuOf(rowNamed('Units'))).toMatchSnapshot()
    expect(menuOf(rowNamed('Theirs'))).toMatchSnapshot()
    expect(menuOf(rowNamed('Ops'))).toMatchSnapshot()
  })

  test("a layer's symbols to scale: on at the step nearest the map's scale, then off", async () => {
    const { units } = sampleLayers()
    await choose(rowNamed('Units'), /^Symbols to scale/)
    // The map at 1:24 000: on at 1:25 000.
    expect(store.layers.get(units)!.style.symbolScale).toBe(25_000)
    const slider = screen.getByRole<HTMLInputElement>('slider')
    // Dragged: said as it moves, kept once let go.
    fireEvent.input(slider, { target: { value: '0' } })
    expect(screen.getByText('Same size at every zoom')).toBeDefined()
    expect(store.layers.get(units)!.style.symbolScale).toBe(25_000)
    fireEvent(slider, new Event('change'))
    expect(store.layers.get(units)!.style.symbolScale).toBeUndefined()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
  })

  test('a layer to scale: its menu turns it off directly', async () => {
    const { units } = sampleLayers()
    act(() => store.updateLayer(units, { style: { symbolScale: 25_000 } }))
    expect(menuOf(rowNamed('Units'))).toContain('Symbols: same size at every zoom')
    await choose(rowNamed('Units'), /^Symbols: same size/)
    expect(store.layers.get(units)!.style.symbolScale).toBeUndefined()
  })

  test("an item's row: the item's menu (the map's)", () => {
    const { units } = sampleLayers()
    expand(units)
    expect(menuOf(itemNamed('Route'))).toEqual(['Rename'])
  })
})

describe('drag and drop', () => {
  test('an item dropped on another layer moves there', () => {
    const { units, plans } = sampleLayers()
    const bridge = [...store.layers.get(units)!.features.values()].find(
      (item) => item.properties.name === 'Bridge'
    )!
    drop(rowNamed('Plans'), 'item', bridge.id)
    expect(store.layerOf(bridge.id)!.id).toBe(plans)
  })

  test('a layer dropped on a folder goes in it; on a layer, just above it', () => {
    const { hidden, plans } = sampleLayers()
    drop(rowNamed('Ops'), 'layer', hidden)
    expect(store.personal.folderOf(store.layers.get(hidden)!)).toBe('Ops')
    expect(actions.reordered).toHaveBeenCalled()
    drop(rowNamed('Plans'), 'layer', hidden, -1) // the row's upper half
    const order = describeList().filter((line) => /Plans|Hidden one/.test(line))
    expect(order[0]).toMatch(/Hidden one/)
    expect(store.personal.folderOf(store.layers.get(plans)!)).toBe('Ops')
  })

  test('while a layer is dragged, the place to take it out of its folder shows, until dropped', () => {
    const { units } = sampleLayers()
    const dragging = () => list.querySelector('.oim-ul-dragging-layer') !== null
    fireEvent.dragStart(rowNamed('Units'), { dataTransfer: { setData: () => {} } })
    expect(dragging()).toBe(true)
    // The row moves elsewhere in the list: it never hears that its drag has ended.
    drop(list.querySelector<HTMLElement>('.oim-ul-drop-out')!, 'layer', units)
    expect(store.personal.folderOf(store.layers.get(units)!)).toBeNull()
    expect(dragging()).toBe(false)
  })
})
