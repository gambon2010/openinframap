import { beforeEach, describe, expect, test } from 'vitest'
import type { Map } from 'maplibre-gl'
import { Layer, LayerGroup, LayerSwitcher } from '@russss/maplibregl-layer-switcher'
import {
  yoursFirst,
  assignSections,
  buildDataLayers,
  entryTick,
  followChanges,
  groupTick,
  Switcher
} from './data-layers.ts'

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

describe('followChanges', () => {
  const switcherWithBuildings = () =>
    new LayerSwitcher([new Layer('B', 'Buildings', 'buildings_', false)]) as unknown as Switcher

  test('an entry switched by other code redraws the panel', () => {
    const switcher = switcherWithBuildings()
    let redrawn = 0
    followChanges(switcher, () => redrawn++)
    switcher.setVisibility('B', true)
    expect(switcher._visible).toEqual(['B'])
    expect(redrawn).toBe(1)
  })

  test('the entries read again from the address redraw the panel', () => {
    const switcher = switcherWithBuildings() as Switcher & { setURLString(value: string): void }
    let redrawn = 0
    followChanges(switcher, () => redrawn++)
    switcher.setURLString('B')
    expect(switcher._visible).toEqual(['B'])
    expect(redrawn).toBe(1)
  })
})

describe('the Data layers panel', () => {
  // A key as the key module draws it: a section's heading, its table, a tick box per row.
  const keyPane = () => {
    const holder = document.createElement('div')
    holder.innerHTML = `
      <button class="oim-key-show-all">Show all</button>
      <div class="oim-key-body">
        <h3>Power</h3>
        <table><tr data-hide='{"layers":["power_line"]}'><td>Line</td><td><span></span></td>
          <td><input type="checkbox" class="oim-key-toggle" checked></td></tr></table>
        <h3>Telecoms cables</h3>
        <table><tr data-hide='{"layers":["telecoms_line"]}'><td>Cable</td><td><span></span></td>
          <td><input type="checkbox" class="oim-key-toggle" checked></td></tr></table>
        <h3>Mystery</h3>
        <table><tr data-hide='{"layers":["nothing_here"]}'><td>Thing</td><td><span></span></td>
          <td><input type="checkbox" class="oim-key-toggle" checked></td></tr></table>
      </div>`
    document.body.append(holder)
    return holder.querySelector<HTMLElement>('.oim-key-body')!
  }
  const map = {
    getStyle: () => ({
      layers: [
        { id: 'power_line', type: 'line' },
        { id: 'telecoms_line', type: 'line' }
      ]
    })
  } as unknown as Map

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
    const pane = keyPane()
    const built = buildDataLayers(map, switcher, pane)
    const box = (title: string) =>
      [...built.panel.querySelectorAll<HTMLLabelElement>('label.oim-dl-label')]
        .find((l) => l.textContent?.trim() === title)!
        .querySelector('input')!
    const change = (input: HTMLInputElement, checked: boolean) => {
      input.checked = checked
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }
    return { switcher, pane, panel: built.panel, box, change }
  }

  beforeEach(() => localStorage.clear())

  test('groups as headings, a tick box but for a choice of one', () => {
    const { panel: p } = panel()
    const headings = [...p.querySelectorAll('h3.oim-dl-group')]
    expect(headings.map((h) => [h.textContent?.trim(), h.querySelector('input')?.type ?? null])).toEqual([
      ['Infrastructure', 'checkbox'],
      ['Background', null],
      ['Other', null]
    ])
  })

  test('each key section under its entry: by name, by the layers it draws, else Other', () => {
    const { panel: p } = panel()
    const under = (title: string) =>
      [...p.querySelectorAll('.oim-dl-entry')]
        .find((row) => row.querySelector('.oim-dl-head')?.textContent?.includes(title))!
        .querySelector('.oim-dl-sections')!.textContent
    expect(under('Power')).toContain('Line')
    expect(under('Telecoms')).toContain('Cable')
    expect(under('Mystery')).toContain('Thing')
  })

  test('the key moved into the panel, its Show all in the title bar', () => {
    const { pane, panel: p } = panel()
    expect(pane.classList.contains('oim-key-body')).toBe(false)
    expect(p.querySelector('.oim-key-body h3:not(.oim-dl-group)')?.textContent).toBe('Power')
    expect(p.querySelector('.oim-panel-header .oim-key-show-all')).not.toBeNull()
  })

  test('an entry ticked: switched on; the group then half ticked, then ticked', () => {
    const { switcher, box, change } = panel()
    change(box('Power'), true)
    expect(switcher._visible).toContain('P')
    expect(box('Infrastructure').indeterminate).toBe(true)
    change(box('Telecoms'), true)
    expect(box('Infrastructure').checked).toBe(true)
    expect(box('Infrastructure').indeterminate).toBe(false)
  })

  test('a group ticked: all its entries on, then all off', () => {
    const { switcher, box, change } = panel()
    change(box('Infrastructure'), true)
    expect(switcher._visible).toEqual(expect.arrayContaining(['P', 'T']))
    change(box('Infrastructure'), false)
    expect(switcher._visible).not.toContain('P')
    expect(switcher._visible).not.toContain('T')
  })

  test('a choice of one: the other goes off', () => {
    const { switcher, box, change } = panel()
    change(box('Night'), true)
    expect(switcher._visible).toContain('night')
    expect(switcher._visible).not.toContain('day')
  })

  test("a key row ticked under an entry that's off: the entry on", () => {
    const { switcher, panel: p, change } = panel()
    const row = p.querySelector<HTMLInputElement>('input.oim-key-toggle')!
    change(row, true)
    expect(switcher._visible).toContain('P')
  })

  test('an entry with a key row unticked: half ticked', () => {
    const { box, panel: p, change } = panel()
    change(box('Power'), true)
    change(p.querySelector<HTMLInputElement>('input.oim-key-toggle')!, false)
    expect(box('Power').checked).toBe(true)
    expect(box('Power').indeterminate).toBe(true)
  })

  test('unfolded with its caret, remembered for the next time', () => {
    const { panel: p } = panel()
    const caret = p.querySelector<HTMLButtonElement>('button.oim-dl-caret')!
    const sections = caret.closest('.oim-dl-entry')!.querySelector<HTMLElement>('.oim-dl-sections')!
    expect(sections.hidden).toBe(true)
    caret.click()
    expect(sections.hidden).toBe(false)
    expect(caret.getAttribute('aria-expanded')).toBe('true')
    const again = panel().panel.querySelector('button.oim-dl-caret')!
    expect(again.getAttribute('aria-expanded')).toBe('true')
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
