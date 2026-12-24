import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { Map } from 'maplibre-gl'
import { Layer, LayerGroup, LayerSwitcher } from '@russss/maplibregl-layer-switcher'
import type { KeySection } from '../types.ts'
import {
  DataLayers,
  type Switcher,
  assignSections,
  entryTick,
  groupTick,
  switcherChanges,
  yoursFirst
} from './data-layers.tsx'
import { buildKey } from './key/key-data.tsx'

const styleLayers = [
  { id: 'power_line_1', type: 'line', paint: { 'line-color': '#ff0000' } },
  { id: 'power_plant', type: 'fill' },
  { id: 'telecoms_line', type: 'line' },
  { id: 'site_points', type: 'symbol' }
]
const entries = [
  { id: 'P', title: 'Power', prefix: 'power_' },
  { id: 'T', title: 'Telecoms', prefix: 'telecoms_' },
  { id: 'H', title: 'Health and emergency', prefix: 'site_' },
  { id: 'M', title: 'Military', prefix: 'site_' },
  { id: 'S', title: 'Damage and threats', prefix: 'status_' }
]

describe('Data layers: which entry a key section goes under', () => {
  test('the entry of the same name, else the one drawing its layers, else none', () => {
    const owner = assignSections(
      [
        { title: 'Power Lines', specs: [{ layers: ['power_line'] }] },
        { title: 'Power Plants', specs: [{ layers: ['power_plant'] }] },
        { title: 'Telecoms', specs: [{ layers: ['telecoms_line'] }] },
        // Sites share their layers: by name.
        { title: 'Military', specs: [{ layers: ['site_points'] }] },
        // A key with no tick boxes: by name.
        { title: 'Damage and threats', specs: [] },
        { title: 'Something else', specs: [] }
      ],
      entries,
      styleLayers
    )
    expect(owner).toEqual({
      'Power Lines': 'P',
      'Power Plants': 'P',
      Telecoms: 'T',
      Military: 'M',
      'Damage and threats': 'S',
      'Something else': null
    })
  })
})

describe('Data layers: a group’s tick box', () => {
  test('ticked when all its entries are on, half when some are', () => {
    const group = entries.slice(0, 2)
    expect(groupTick(group, ['P', 'T'])).toEqual({ checked: true, indeterminate: false })
    expect(groupTick(group, ['P'])).toEqual({ checked: false, indeterminate: true })
    expect(groupTick(group, ['H'])).toEqual({ checked: false, indeterminate: false })
  })

  test('an entry: ticked when on, half when some of its key rows are unticked', () => {
    expect(entryTick(true, [true, true])).toEqual({ checked: true, indeterminate: false })
    expect(entryTick(true, [false, true])).toEqual({ checked: true, indeterminate: true })
    // Off: nothing of it shows, whatever its rows say.
    expect(entryTick(false, [false, true])).toEqual({ checked: false, indeterminate: false })
  })
})

describe("the switcher's changes", () => {
  const switcherWithBuildings = () =>
    new LayerSwitcher([new Layer('B', 'Buildings', 'buildings_', false)]) as unknown as Switcher

  test('an entry switched by other code is one', () => {
    const switcher = switcherWithBuildings()
    const changed = vi.fn()
    switcherChanges(switcher).onChange(changed)
    switcher.setVisibility('B', true)
    expect(switcher._visible).toEqual(['B'])
    expect(changed).toHaveBeenCalledOnce()
  })

  test('so are the entries read again from the address', () => {
    const switcher = switcherWithBuildings() as Switcher & { setURLString(value: string): void }
    const changed = vi.fn()
    switcherChanges(switcher).onChange(changed)
    switcher.setURLString('B')
    expect(switcher._visible).toEqual(['B'])
    expect(changed).toHaveBeenCalledOnce()
  })
})

describe('the Data layers panel', () => {
  const map = {
    isStyleLoaded: () => false,
    once: () => undefined,
    on: () => undefined,
    getFilter: () => undefined,
    setFilter: () => undefined,
    getStyle: () => ({
      layers: [
        { id: 'power_line', type: 'line' },
        { id: 'telecoms_line', type: 'line' }
      ]
    })
  } as unknown as Map
  const key: KeySection[] = [
    { title: 'Power', rows: [['Line', null, { layers: ['power_line'] }]] },
    { title: 'Telecoms cables', rows: [['Cable', null, { layers: ['telecoms_line'] }]] },
    { title: 'Mystery', rows: [['Thing', null, { layers: ['nothing_here'] }]] }
  ]

  /** Infrastructure (Power, Telecoms), a choice of one background (radio buttons). */
  const panel = () => {
    const switcher = new LayerSwitcher([
      new LayerGroup('Infrastructure', [
        new Layer('P', 'Power', 'power_', false),
        new Layer('T', 'Telecoms', 'telecoms_', false)
      ]),
      new LayerGroup('Background', [
        new Layer('day', 'Day', 'bg_', 'bg', true),
        new Layer('night', 'Night', 'bg_', 'bg', false)
      ])
    ]) as unknown as Switcher
    buildKey(map, document.createElement('div'), key)
    const onClose = vi.fn()
    const shown = render(
      <DataLayers map={map} switcher={switcher} switched={switcherChanges(switcher)} onClose={onClose} />
    )
    return { switcher, onClose, ...shown }
  }
  const box = (name: string) => screen.getByLabelText<HTMLInputElement>(name)
  const entry = (name: string) =>
    screen.getByText(name, { selector: '.oim-dl-label' }).closest<HTMLElement>('.oim-dl-entry')!
  const unfold = (name: string) => userEvent.click(within(entry(name)).getAllByRole('button')[0])

  beforeEach(() => localStorage.clear())

  test('groups as headings, a tick box but for a choice of one', () => {
    const { container } = panel()
    const headings = [...container.querySelectorAll('h3.oim-dl-group')]
    expect(headings.map((h) => [h.textContent, h.querySelector('input')?.type ?? null])).toEqual([
      ['Infrastructure', 'checkbox'],
      ['Background', null],
      ['Other', null]
    ])
  })

  test('each key section under its entry: by name, by the layers it draws, else Other', async () => {
    panel()
    for (const [name, line] of [
      ['Power', 'Line'],
      ['Telecoms', 'Cable'],
      ['Mystery', 'Thing']
    ]) {
      const row = entry(name)
      await unfold(name)
      expect(row.textContent).toContain(line)
    }
  })

  test('an entry ticked: switched on; the group then half ticked, then ticked', async () => {
    const { switcher } = panel()
    await userEvent.click(box('Power'))
    expect(switcher._visible).toContain('P')
    expect(box('Infrastructure').indeterminate).toBe(true)
    await userEvent.click(box('Telecoms'))
    expect(box('Infrastructure').checked).toBe(true)
    expect(box('Infrastructure').indeterminate).toBe(false)
  })

  test('a group ticked: all its entries on, then all off', async () => {
    const { switcher } = panel()
    await userEvent.click(box('Infrastructure'))
    expect(switcher._visible).toEqual(expect.arrayContaining(['P', 'T']))
    await userEvent.click(box('Infrastructure'))
    expect(switcher._visible).not.toContain('P')
    expect(switcher._visible).not.toContain('T')
  })

  test('switched by other code (the 3D view, the address): the tick box follows', () => {
    const { switcher } = panel()
    act(() => switcher.setVisibility('P', true))
    expect(box('Power').checked).toBe(true)
  })

  test('a choice of one: the other goes off', async () => {
    const { switcher } = panel()
    await userEvent.click(box('Night'))
    expect(switcher._visible).toContain('night')
    expect(switcher._visible).not.toContain('day')
    expect(box('Day').checked).toBe(false)
  })

  test('a key row unticked: hidden, its entry half ticked; Show all shows it again', async () => {
    panel()
    await userEvent.click(box('Power'))
    await unfold('Power')
    const row = screen.getByText('Line').closest('tr')!
    const tick = within(row).getByRole<HTMLInputElement>('checkbox')
    await userEvent.click(tick)
    expect(tick.checked).toBe(false)
    expect(row.className).toBe('oim-key-row-hidden')
    expect(box('Power').checked).toBe(true)
    expect(box('Power').indeterminate).toBe(true)
    await userEvent.click(screen.getByText('Show all'))
    expect(tick.checked).toBe(true)
    expect(box('Power').indeterminate).toBe(false)
  })

  test("a key row ticked under an entry that's off: the entry on", async () => {
    const { switcher } = panel()
    await unfold('Power')
    const tick = within(screen.getByText('Line').closest('tr')!).getByRole('checkbox')
    await userEvent.click(tick)
    expect(switcher._visible).not.toContain('P')
    await userEvent.click(tick)
    expect(switcher._visible).toContain('P')
  })

  test('unfolded with its caret, remembered for the next time', async () => {
    const { unmount } = panel()
    expect(screen.queryByText('Line')).toBeNull()
    await unfold('Power')
    expect(screen.getByText('Line')).toBeTruthy()
    unmount()
    panel()
    expect(screen.getByText('Line')).toBeTruthy()
    expect(within(entry('Power')).getAllByRole('button')[0].getAttribute('aria-expanded')).toBe('true')
  })

  test('closed by its ×', async () => {
    const { onClose, container } = panel()
    const header = container.querySelector<HTMLElement>('.oim-panel-header')!
    await userEvent.click(within(header).getAllByRole('button').at(-1)!)
    expect(onClose).toHaveBeenCalledOnce()
  })
})

test("My layers' group comes first, the others in their order", () => {
  const groups = ['Overlays', 'Infrastructure', 'My layers', 'Terrain'].map((title) => ({ title }))
  expect(yoursFirst(groups).map((g) => g.title)).toEqual([
    'My layers',
    'Overlays',
    'Infrastructure',
    'Terrain'
  ])
})
