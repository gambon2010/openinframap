// The selected items' card in the details panel (inspector.tsx, editor/), on a real
// store: what it shows, what it changes, read-only when locked, closed when nothing is
// selected.
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { Changes } from '../../../core/changes.ts'
import { DetailsPanel } from '../../../ui/details-panel.tsx'
import { leftColumn } from '../../../ui/left-column.tsx'
import type { FeatureProps } from '../model/model.ts'
import { Store } from '../state/store.ts'
import { Inspector } from './inspector.tsx'
import type { Workspace } from './workspace.tsx'

const POINT: GeoJSON.Point = { type: 'Point', coordinates: [7, 48] }
const UNIT = 'SFGPUCI----F---'

/** A workspace on a real store, the selection kept in a list. */
class TestWorkspace extends Changes {
  readonly store = new Store()
  selected: string[] = []
  readonly tools = {
    selection: () => this.selected,
    select: (id: string | null) => this.select(id ? [id] : []),
    deleteSelected: () => this.store.deleteFeatures(this.selected)
  }
  // 1 pixel is 0.01°, y down.
  readonly map = {
    project: ([lng, lat]: [number, number]) => ({ x: lng * 100, y: -lat * 100 }),
    unproject: ([x, y]: [number, number]) => ({ lng: x / 100, lat: -y / 100 })
  }
  private readonly inspector = new Inspector(this as unknown as Workspace)

  constructor() {
    super()
    this.store.onChange(() => this.update())
  }

  update() {
    this.inspector.sync()
    this.notify()
  }

  select(ids: string[]) {
    this.selected = ids
    this.update()
  }
}

let ws: TestWorkspace
let layer: string

const add = (properties: Partial<FeatureProps> = {}, to = layer) =>
  ws.store.addFeature(to, POINT, { kind: 'marker', ...properties })
const itemNow = (id: string) => ws.store.layerOf(id)?.features.get(id)
const select = (...ids: string[]) => act(() => ws.select(ids))
const field = (name: string) => document.querySelector<HTMLInputElement>(`[data-field="${name}"]`)
const off = (element: Element) => element.matches(':disabled') || element.closest('fieldset')?.disabled
const note = () => document.querySelector('.oim-ul-locked-note')?.textContent
const padlock = () => document.querySelector<HTMLButtonElement>('.oim-ul-item-lock')

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('fetch', async () => new Response('{}'))
  leftColumn.details.close()
  ws = new TestWorkspace()
  layer = ws.store.createLayer('Ops')
  render(<DetailsPanel details={leftColumn.details} />)
})

describe("one item's card", () => {
  test('its name, what it is and its layer; follows its changes, the focus kept', async () => {
    const id = add({ name: 'Bridge' })
    select(id)
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Bridge')
    expect(screen.getByRole('heading', { level: 4 }).textContent).toBe('Marker · Ops')
    const name = field('title')!
    await userEvent.clear(name)
    await userEvent.type(name, 'Old bridge')
    // Enter: the browser says the field changed, the focus stays in it.
    fireEvent(name, new Event('change'))
    expect(itemNow(id)?.properties.name).toBe('Old bridge')
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Old bridge')
    // The same field: typing goes on in it.
    expect(document.activeElement).toBe(name)
    act(() => ws.store.undo())
    expect(name.value).toBe('Bridge')
  })

  test("another item: its own card, nothing kept from the last one's", async () => {
    const [a, b] = [add({ name: 'A' }), add({ name: 'B' })]
    select(a)
    await userEvent.type(field('title')!, ' not given')
    select(b)
    expect(field('title')!.value).toBe('B')
  })

  test('nothing selected any more: closed; closed by hand: nothing selected', async () => {
    const id = add()
    select(id)
    select()
    expect(leftColumn.details.isOpen()).toBe(false)
    select(id)
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(ws.selected).toEqual([])
  })

  test("another feature's details take its place: nothing selected", () => {
    select(add())
    act(() => leftColumn.details.show(<p>A power line</p>))
    expect(ws.selected).toEqual([])
    expect(screen.getByText('A power line')).not.toBeNull()
  })

  test('deleted: closed', async () => {
    select(add())
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(leftColumn.details.isOpen()).toBe(false)
  })

  test('duplicated: a copy 24 pixels aside, selected', async () => {
    const id = add({ name: 'Bridge' })
    select(id)
    await userEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
    const [copy] = ws.selected
    expect(copy).not.toBe(id)
    const { coordinates } = itemNow(copy)!.geometry as GeoJSON.Point
    expect(coordinates[0]).toBeCloseTo(7.24)
    expect(coordinates[1]).toBeCloseTo(47.76)
  })

  test("a unit's code and details: chosen, added, removed", async () => {
    const id = add({ kind: 'symbol', sidc: UNIT, modifiers: { T: '2nd Bn' } })
    select(id)
    expect(field('title')!.value).toBe('2nd Bn')
    await userEvent.selectOptions(field('echelon')!, 'H')
    expect(itemNow(id)?.properties.sidc?.[11]).toBe('H')
    await userEvent.click(screen.getByRole('button', { name: 'HQ' }))
    expect(screen.getByRole('button', { name: 'HQ' }).getAttribute('aria-pressed')).toBe('true')
    await userEvent.selectOptions(field('status')!, 'A')
    expect(field('condition')!.disabled).toBe(true)
    const rows = () => document.querySelectorAll('.oim-ul-detail').length
    const before = rows()
    const [, first] = field('add-detail')!.querySelectorAll('option')
    await userEvent.selectOptions(field('add-detail')!, first.value)
    expect(rows()).toBe(before + 1)
  })
})

describe('locked', () => {
  test('an item that can be changed: its controls on, a padlock that locks it', async () => {
    const id = add()
    select(id)
    expect(off(field('title')!)).toBeFalsy()
    expect(note()).toBeUndefined()
    await userEvent.click(padlock()!)
    expect(itemNow(id)?.properties.locked).toBe(true)
  })

  test('a locked item: read-only but Done, says why, a padlock that unlocks it', async () => {
    const id = add({ locked: true })
    select(id)
    expect(off(field('title')!)).toBe(true)
    expect(off(field('layer')!)).toBe(true)
    expect(off(screen.getByRole('button', { name: 'Duplicate' }))).toBe(true)
    expect(off(screen.getByRole('button', { name: 'Done' }))).toBeFalsy()
    expect(note()).toBe('Locked: unlock it to change, move or delete it.')
    expect(padlock()!.getAttribute('aria-pressed')).toBe('true')
    await userEvent.click(padlock()!)
    expect(itemNow(id)?.properties.locked).toBeUndefined()
    expect(off(field('title')!)).toBeFalsy()
  })

  test('in a locked layer: read-only, the layer named as why, no padlock', () => {
    const id = add()
    ws.store.updateLayer(layer, { style: { locked: true } })
    select(id)
    expect(off(field('title')!)).toBe(true)
    expect(note()).toBe('In a locked layer: unlock it in the list to change this.')
    expect(padlock()).toBeNull()
  })
})

describe("several items' card", () => {
  test('says what they are, and "(mixed)" where they differ', () => {
    const friend = add({ kind: 'symbol', sidc: UNIT, modifiers: { T: '2nd Bn' } })
    const hostile = add({ kind: 'symbol', sidc: 'SHGPUCI----F---' })
    select(friend, hostile, add({ name: 'Bridge' }))
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('3 items selected')
    expect(screen.getAllByRole('listitem').map((line) => line.textContent)).toEqual([
      '2nd Bn · Infantry',
      'Infantry',
      'Bridge · Marker'
    ])
    expect(field('bulk-identity')!.textContent).toContain('(mixed)')
    expect(field('bulk-status')!.value).toBe('P')
  })

  test('a status for all of them: one step to undo', async () => {
    const ids = ['SFGPUCI----F---', 'SHGPUCI----F---'].map((sidc) => add({ kind: 'symbol', sidc }))
    select(...ids)
    await userEvent.selectOptions(field('bulk-status')!, 'A')
    expect(ids.map((id) => itemNow(id)?.properties.sidc?.[3])).toEqual(['A', 'A'])
    act(() => ws.store.undo())
    expect(ids.map((id) => itemNow(id)?.properties.sidc?.[3])).toEqual(['P', 'P'])
  })

  test('moved: only those that can be changed when it is done', async () => {
    const other = ws.store.createLayer('Other')
    const closing = ws.store.createLayer('Closing')
    const [a, locked, c] = [add(), add({ locked: true }), add({}, closing)]
    select(a, locked, c)
    act(() => ws.store.updateLayer(closing, { style: { locked: true } }))
    expect(note()).toBe('1 in locked layers are left as they are.')
    await userEvent.selectOptions(field('bulk-layer')!, other)
    expect([a, locked, c].map((id) => ws.store.layerOf(id)?.id)).toEqual([other, layer, closing])
  })

  test('deleted after asking', async () => {
    const ids = [add(), add()]
    select(...ids)
    await userEvent.click(screen.getByRole('button', { name: 'Delete all' }))
    expect(itemNow(ids[0])).toBeDefined()
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(ids.map(itemNow)).toEqual([undefined, undefined])
  })
})
