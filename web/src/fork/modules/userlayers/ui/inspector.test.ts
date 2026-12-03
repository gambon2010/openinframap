import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { UserFeature, UserLayer } from '../model/model.ts'
import type { Workspace } from './workspace.ts'

// The details panel: what it was asked to show, and its close callback.
const panel = vi.hoisted(() => ({
  shown: [] as { card: HTMLElement; onClose: () => void }[],
  closed: 0
}))
vi.mock('../../../ui/left-column.ts', () => ({
  leftColumn: {
    details: {
      show: (card: HTMLElement, onClose: () => void) => panel.shown.push({ card, onClose }),
      close: () => panel.closed++
    }
  }
}))
// The cards themselves (editor/): a title bar, a field, a button and Done; the
// several items' card keeps the actions it was given.
const bulk = vi.hoisted(() => ({ actions: null as null | Record<string, (...a: never[]) => unknown> }))
vi.mock('./editor/index.ts', async () => {
  const { el } = await import('redom')
  const card = () =>
    el(
      '.card',
      el('.oim-popup-header', 'Title'),
      el('input', { 'data-field': 'name' }),
      el('button.other', 'Duplicate'),
      el('button.primary', 'Done')
    )
  return {
    buildEditor: card,
    buildBulkCard: (
      _items: unknown,
      _layers: unknown,
      actions: Record<string, (...a: never[]) => unknown>
    ) => {
      bulk.actions = actions
      return card()
    }
  }
})
vi.mock('../../../ui/ask.ts', () => ({ askToConfirm: () => Promise.resolve(true) }))

import { Inspector } from './inspector.ts'

const item = (id: string, locked = false): UserFeature => ({
  type: 'Feature',
  id,
  geometry: { type: 'Point', coordinates: [7, 48] },
  properties: { kind: 'marker', name: id, ...(locked ? { locked: true } : {}) }
})

const layer = (id: string, items: UserFeature[], locked = false): UserLayer => ({
  id,
  name: id,
  style: locked ? { locked: true } : {},
  features: new Map(items.map((f) => [f.id as string, f]))
})

/** A workspace with these layers, these items selected. */
function workspace(layers: UserLayer[], selected: string[]) {
  const byId = new Map(layers.map((l) => [l.id, l]))
  const store = {
    layers: byId,
    layerOf: (id: string) => layers.find((l) => l.features.has(id)),
    view: {
      live: true,
      canEdit: (l: UserLayer) => !l.style.locked,
      canEditItem: (l: UserLayer, f: UserFeature) => !l.style.locked && !f.properties.locked
    },
    updateFeature: vi.fn(),
    updateFeatures: vi.fn(),
    moveFeature: vi.fn(),
    moveFeatures: vi.fn()
  }
  const tools = {
    selection: () => selected,
    selected: (selected[0] ?? null) as string | null,
    select: vi.fn(),
    deleteSelected: vi.fn()
  }
  return { store, tools, ws: { store, tools } as unknown as Workspace }
}

const lastCard = () => panel.shown[panel.shown.length - 1].card
const lockButton = () => lastCard().querySelector<HTMLButtonElement>('.oim-ul-item-lock')
const note = () => lastCard().querySelector('.oim-ul-locked-note')?.textContent

beforeEach(() => {
  panel.shown = []
  panel.closed = 0
  bulk.actions = null
})

describe("one item's card", () => {
  test('shown once, rebuilt only when the item changes', async () => {
    const a = item('a')
    const { ws } = workspace([layer('L', [a])], ['a'])
    const inspector = new Inspector(ws)
    await inspector.sync()
    await inspector.sync()
    expect(panel.shown).toHaveLength(1)
    ws.store.layerOf('a')!.features.set('a', { ...a, properties: { ...a.properties, name: 'b' } })
    await inspector.sync()
    expect(panel.shown).toHaveLength(2)
  })

  test('closed when nothing is selected any more, and only then', async () => {
    const w = workspace([layer('L', [item('a')])], ['a'])
    const inspector = new Inspector(w.ws)
    await inspector.sync()
    w.tools.selected = null
    w.tools.selection = () => []
    await inspector.sync()
    await inspector.sync()
    expect(panel.closed).toBe(1)
  })

  test('closing it deselects', async () => {
    const w = workspace([layer('L', [item('a')])], ['a'])
    await new Inspector(w.ws).sync()
    panel.shown[0].onClose()
    expect(w.tools.select).toHaveBeenCalledWith(null)
  })

  test('an editable item: its controls on, no note, a padlock that locks it', async () => {
    const w = workspace([layer('L', [item('a')])], ['a'])
    await new Inspector(w.ws).sync()
    expect(lastCard().querySelector<HTMLInputElement>('input')!.disabled).toBe(false)
    expect(note()).toBeUndefined()
    expect(lockButton()!.getAttribute('aria-pressed')).toBe('false')
    lockButton()!.click()
    expect(w.store.updateFeature.mock.calls[0][1].properties.locked).toBe(true)
  })

  test('a locked item: read-only but Done, its note, a padlock that unlocks it', async () => {
    const w = workspace([layer('L', [item('a', true)])], ['a'])
    await new Inspector(w.ws).sync()
    expect(lastCard().querySelector<HTMLInputElement>('input')!.disabled).toBe(true)
    expect(lastCard().querySelector<HTMLButtonElement>('button.other')!.disabled).toBe(true)
    expect(lastCard().querySelector<HTMLButtonElement>('button.primary')!.disabled).toBe(false)
    expect(note()).toBe('Locked: unlock it to change, move or delete it.')
    expect(lockButton()!.getAttribute('aria-pressed')).toBe('true')
    lockButton()!.click()
    expect(w.store.updateFeature.mock.calls[0][1].properties.locked).toBeUndefined()
  })

  test('in a locked layer: read-only, the layer named as why, no padlock', async () => {
    const w = workspace([layer('L', [item('a')], true)], ['a'])
    await new Inspector(w.ws).sync()
    expect(lastCard().querySelector<HTMLInputElement>('input')!.disabled).toBe(true)
    expect(note()).toBe('In a locked layer: unlock it in the list to change this.')
    expect(lockButton()).toBeNull()
  })
})

describe("several items' card", () => {
  test('one card for all of them', async () => {
    const w = workspace([layer('L', [item('a'), item('b')])], ['a', 'b'])
    await new Inspector(w.ws).sync()
    expect(panel.shown).toHaveLength(1)
    expect(bulk.actions).not.toBeNull()
  })

  test('moved: only those that can be changed and are elsewhere', async () => {
    const w = workspace(
      [layer('L', [item('a'), item('b', true)]), layer('M', [item('c')]), layer('N', [])],
      ['a', 'b', 'c']
    )
    await new Inspector(w.ws).sync()
    bulk.actions!.moveTo('M' as never)
    expect(w.store.moveFeatures).toHaveBeenCalledWith(['a'], 'M')
  })

  test('a layer locked while the card is open: its items are left alone', async () => {
    const layers = [layer('L', [item('a')]), layer('M', [item('c')])]
    const w = workspace(layers, ['a', 'c'])
    await new Inspector(w.ws).sync()
    layers[1].style.locked = true
    bulk.actions!.moveTo('N' as never)
    expect(w.store.moveFeatures).toHaveBeenCalledWith(['a'], 'N')
  })

  test('deleted after asking', async () => {
    const w = workspace([layer('L', [item('a'), item('b')])], ['a', 'b'])
    await new Inspector(w.ws).sync()
    bulk.actions!.remove()
    await Promise.resolve()
    await Promise.resolve()
    expect(w.tools.deleteSelected).toHaveBeenCalled()
  })
})
