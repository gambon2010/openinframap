import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { UserLayer } from '../model/model.ts'
import type { Tool } from '../map/tools.types.ts'
import type { Workspace } from './workspace.ts'

// The symbol picker: which page it was opened on, and what to call with a pick.
const picker = vi.hoisted(() => ({
  opened: [] as string[],
  onPick: null as null | ((pick: { sidc: string; name: string; geometry?: string }) => void)
}))
vi.mock('./palette.ts', () => ({
  Palette: class {
    el = document.createElement('div')
    constructor(onPick: typeof picker.onPick) {
      picker.onPick = onPick
    }
    open(mode: string) {
      picker.opened.push(mode)
      return Promise.resolve()
    }
  }
}))
// The graphics library: how many points each made-up graphic takes.
vi.mock('../graphics/graphics.ts', () => ({
  graphicsLibrary: () => Promise.resolve({}),
  pointCount: (_lib: unknown, sidc: string) =>
    ({ AXIS: { min: 2, max: Infinity }, THREE: { min: 3, max: 3 }, MANY: { min: 2, max: 10_000 } })[sidc] ??
    null,
  isAxis: (_lib: unknown, sidc: string) => sidc === 'AXIS'
}))
const told = vi.hoisted(() => [] as string[])
vi.mock('../../../ui/ask.ts', () => ({
  tell: (message: string) => told.push(message),
  askToConfirm: () => Promise.resolve(true)
}))

import { Toolbar } from './toolbar.ts'

const layer = (id: string, locked = false): UserLayer => ({
  id,
  name: id,
  style: locked ? { locked: true } : {},
  features: new Map()
})

function workspace({ pending = 0, playback = false } = {}) {
  const tools = {
    tool: { mode: 'select' } as Tool,
    hints: [] as string[],
    setTool(tool: Tool, hint = '') {
      tools.tool = tool
      tools.hints.push(hint)
    }
  }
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
    setActive: vi.fn()
  }
  const ws = {
    tools,
    store,
    timeline: { open: vi.fn(), close: vi.fn() },
    isOpen: true,
    busy: null,
    canSave: () => pending > 0,
    update: vi.fn(),
    newLayer: vi.fn()
  }
  return { tools, store, ws: ws as unknown as Workspace }
}

beforeEach(() => {
  picker.opened = []
  told.splice(0)
})

describe('choosing a tool', () => {
  test('a line: drawn point by point, with its hint', () => {
    const { tools, ws } = workspace()
    new Toolbar(ws).chooseTool('line')
    expect(tools.tool).toEqual({ mode: 'line', points: [] })
    expect(tools.hints.at(-1)).toMatch(/^Click to add points/)
  })

  test('a measured area and a line of sight: measurements', () => {
    const { tools, ws } = workspace()
    const toolbar = new Toolbar(ws)
    toolbar.chooseTool('measure-area')
    expect(tools.tool).toEqual({ mode: 'area', points: [], properties: { kind: 'measure', measure: 'area' } })
    toolbar.chooseTool('measure-sight')
    expect(tools.tool).toMatchObject({
      mode: 'line',
      max: 2,
      properties: { kind: 'measure', measure: 'sight' }
    })
  })

  test('range rings and a marker: placed by clicking', () => {
    const { tools, ws } = workspace()
    const toolbar = new Toolbar(ws)
    toolbar.chooseTool('measure-rings')
    expect(tools.tool).toMatchObject({ mode: 'place', properties: { kind: 'measure', measure: 'rings' } })
    toolbar.chooseTool('marker')
    expect(tools.tool).toEqual({ mode: 'place', properties: { kind: 'marker' } })
  })

  test('chosen again: back to Select', () => {
    const { tools, ws } = workspace()
    const toolbar = new Toolbar(ws)
    toolbar.chooseTool('copy')
    expect(tools.tool).toEqual({ mode: 'copy' })
    toolbar.chooseTool('copy')
    expect(tools.tool).toEqual({ mode: 'select' })
  })

  test('symbols and graphics: the picker, on their page', () => {
    const { ws } = workspace()
    const toolbar = new Toolbar(ws)
    toolbar.chooseTool('symbol')
    toolbar.chooseTool('graphic')
    expect(picker.opened).toEqual(['symbols', 'graphics'])
    expect(toolbar.paletteMode).toBe('graphics')
  })
})

describe('a pick in the picker', () => {
  const pick = async (sidc: string, geometry?: string) => {
    const w = workspace()
    new Toolbar(w.ws)
    picker.onPick!({ sidc, name: 'It', geometry })
    await new Promise((done) => setTimeout(done))
    return w.tools
  }

  test('a symbol: placed by clicking', async () => {
    expect((await pick('SFG')).tool).toEqual({ mode: 'place', properties: { kind: 'symbol', sidc: 'SFG' } })
  })

  test('an arrow: drawn along its path', async () => {
    expect((await pick('AXIS', 'line')).tool).toMatchObject({
      mode: 'graphic',
      min: 2,
      max: Infinity,
      axis: true
    })
  })

  test('a graphic of a fixed number of points: that many, said in the hint', async () => {
    const tools = await pick('THREE', 'line')
    expect(tools.tool).toMatchObject({ mode: 'graphic', min: 3, max: 3 })
    expect(tools.hints.at(-1)).toBe('"It": click 3 points on the map. Backspace: take back a point.')
  })

  test('a graphic of a thousand points or more: as many as wanted', async () => {
    expect((await pick('MANY', 'line')).tool).toMatchObject({ min: 2, max: Infinity })
  })

  test("one the library can't draw: said, no tool", async () => {
    const tools = await pick('NONE', 'line')
    expect(told).toEqual(['"It" can\'t be drawn yet.'])
    expect(tools.tool).toEqual({ mode: 'select' })
  })
})

describe('the toolbar drawn', () => {
  const drawn = (options?: { pending?: number; playback?: boolean }) => {
    const toolbar = new Toolbar(workspace(options).ws)
    toolbar.update()
    return toolbar.el
  }

  test('a button per group of tools, with a ▾ for those of several', () => {
    const bar = drawn()
    expect(bar.querySelectorAll('.oim-ul-tool-icon[aria-pressed]')).toHaveLength(6)
    expect(bar.querySelectorAll('.oim-ul-tool-more')).toHaveLength(2)
  })

  test('the layer choice: a locked layer said and not offered, a new one offered', () => {
    const options = [...drawn().querySelectorAll<HTMLOptionElement>('select.oim-ul-target option')]
    expect(options.map((o) => [o.textContent, o.disabled])).toEqual([
      ['A', false],
      ['B (locked)', true],
      ['+ New layer', false]
    ])
  })

  test('changes waiting: Save says how many, Discard on', () => {
    const buttons = [...drawn({ pending: 3 }).querySelectorAll('button')]
    expect(buttons.find((b) => b.textContent === 'Save (3)')?.disabled).toBe(false)
    expect(buttons.find((b) => b.textContent === 'Discard')?.disabled).toBe(false)
  })

  test('nothing waiting: Saved, Discard off', () => {
    const buttons = [...drawn().querySelectorAll('button')]
    expect(buttons.find((b) => b.textContent === 'Saved')?.disabled).toBe(true)
    expect(buttons.find((b) => b.textContent === 'Discard')?.disabled).toBe(true)
  })

  test('playing back: no layer choice, the tools off', () => {
    const bar = drawn({ playback: true })
    expect(bar.querySelector<HTMLSelectElement>('select.oim-ul-target')!.disabled).toBe(true)
    expect(bar.querySelector<HTMLButtonElement>('.oim-ul-tool-icon[aria-pressed]')!.disabled).toBe(true)
  })
})
