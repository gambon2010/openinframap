import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { Tool } from '../map/tools.types.ts'
import type { UserLayer } from '../model/model.ts'
import { Toolbar } from './toolbar.tsx'
import { Toolbox } from './toolbox.ts'
import type { Workspace } from './workspace.tsx'

const layer = (id: string, locked = false): UserLayer => ({
  id,
  name: id,
  style: locked ? { locked: true } : {},
  features: new Map()
})

function workspace({ pending = 0, playback = false } = {}) {
  const store = {
    layers: new Map([layer('A'), layer('B', true)].map((l) => [l.id, l])),
    activeLayer: 'A',
    view: {
      mode: playback ? 'playback' : 'live',
      live: !playback,
      canEdit: (l: UserLayer) => !l.style.locked
    },
    canUndo: true,
    canRedo: false,
    unsavedCount: pending,
    conflicts: [],
    setActive: vi.fn(),
    undo: vi.fn(),
    discard: vi.fn()
  }
  const ws = {
    map: { getContainer: () => document.body },
    tools: { tool: { mode: 'select' } as Tool, setTool: vi.fn(), select: vi.fn() },
    store,
    timeline: { open: vi.fn(), close: vi.fn() },
    busy: '',
    canSave: () => pending > 0,
    save: vi.fn(),
    run: (_label: string, task: () => Promise<void>) => task(),
    update: vi.fn(),
    newLayer: vi.fn()
  }
  const toolbox = new Toolbox(ws as unknown as Workspace)
  return { ...ws, toolbox }
}

function drawn(options?: { pending?: number; playback?: boolean }) {
  const ws = workspace(options)
  const { container } = render(<Toolbar ws={ws as unknown as Workspace} />)
  return { ws, bar: container }
}
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const layerChoice = () => screen.getByRole<HTMLSelectElement>('combobox')

beforeEach(() => localStorage.clear())

describe('the tools', () => {
  test('a button per group of tools, with a ▾ for those of several', () => {
    const { bar } = drawn()
    expect(bar.querySelectorAll('.oim-ul-tool-icon[aria-pressed]')).toHaveLength(6)
    expect(bar.querySelectorAll('.oim-ul-tool-more')).toHaveLength(2)
  })

  test("▾: the group's other tools, one of them chosen", async () => {
    const { ws, bar } = drawn()
    const choose = vi.spyOn(ws.toolbox, 'choose')
    await userEvent.click(bar.querySelectorAll('.oim-ul-tool-more')[1])
    const entries = within(screen.getByRole('menu')).getAllByRole('button')
    expect(entries.length).toBeGreaterThan(1)
    await userEvent.click(entries[0])
    expect(choose).toHaveBeenCalledOnce()
  })

  test('playing back: no layer choice, the tools off', () => {
    const { bar } = drawn({ playback: true })
    expect(layerChoice().disabled).toBe(true)
    expect(bar.querySelector<HTMLButtonElement>('.oim-ul-tool-icon[aria-pressed]')!.disabled).toBe(true)
  })
})

describe('where new items go', () => {
  test('a locked layer said and not offered, a new one offered', () => {
    drawn()
    const options = [...layerChoice().options]
    expect(options.map((option) => [option.textContent, option.disabled])).toEqual([
      ['A', false],
      ['B (locked)', true],
      ['+ New layer', false]
    ])
  })

  test('a new layer: asked for', async () => {
    const { ws } = drawn()
    await userEvent.selectOptions(layerChoice(), '+ New layer')
    expect(ws.newLayer).toHaveBeenCalledOnce()
    expect(ws.store.setActive).not.toHaveBeenCalled()
  })
})

describe('keeping it', () => {
  test('changes waiting: Save says how many; Discard asks first', async () => {
    const { ws } = drawn({ pending: 3 })
    await userEvent.click(button('Save (3)'))
    expect(ws.save).toHaveBeenCalledOnce()
    await userEvent.click(button('Discard'))
    expect(ws.store.discard).not.toHaveBeenCalled()
    const question = within(screen.getByRole('dialog'))
    await userEvent.click(question.getByRole('button', { name: 'Discard' }))
    expect(ws.store.discard).toHaveBeenCalledOnce()
  })

  test('nothing waiting: Saved, Discard off', () => {
    drawn()
    expect(button('Saved').disabled).toBe(true)
    expect(button('Discard').disabled).toBe(true)
  })

  test('undo and redo: on when there is something to take back or do again', async () => {
    const { ws, bar } = drawn()
    const [undo, redo] = bar.querySelectorAll<HTMLButtonElement>('.oim-ul-tool-icon:not([aria-pressed])')
    await userEvent.click(undo)
    expect(ws.store.undo).toHaveBeenCalledOnce()
    expect(redo.disabled).toBe(true)
  })
})
