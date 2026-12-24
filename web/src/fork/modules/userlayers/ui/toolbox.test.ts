// Choosing a tool, and what the symbol picker and a picture's file start (toolbox.ts).
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { Tool } from '../map/tools.types.ts'
import { Toolbox } from './toolbox.ts'
import { TOOL_GROUPS } from './toolbar-tools.ts'
import type { Workspace } from './workspace.tsx'

// The graphics library: how many points each made-up graphic takes.
vi.mock('../graphics/graphics.ts', async (original) => ({
  ...(await original<typeof import('../graphics/graphics.ts')>()),
  graphicsLibrary: () => Promise.resolve({}),
  pointCount: (_lib: unknown, sidc: string) =>
    ({ AXIS: { min: 2, max: Infinity }, THREE: { min: 3, max: 3 }, MANY: { min: 2, max: 10_000 } })[sidc] ??
    null,
  isAxis: (_lib: unknown, sidc: string) => sidc === 'AXIS'
}))
const told = vi.hoisted(() => [] as string[])
vi.mock('../../../ui/ask.tsx', () => ({ tell: (message: string) => told.push(message) }))
const picture = vi.hoisted(() => ({ file: null as File | null }))
vi.mock('../io/files.ts', () => ({ pickFile: () => Promise.resolve(picture.file) }))
vi.mock('./images.ts', () => ({ prepareImage: () => Promise.resolve({ mime: 'image/png', data: 'AA==' }) }))
vi.mock('../state/api.ts', () => ({ uploadImage: () => Promise.resolve('pic-1') }))

function workspace() {
  const tools = {
    tool: { mode: 'select' } as Tool,
    hints: [] as string[],
    setTool(tool: Tool, hint = '') {
      tools.tool = tool
      tools.hints.push(hint)
    }
  }
  const ws = { tools, update: vi.fn(), run: (_label: string, task: () => Promise<void>) => task() }
  return { tools, toolbox: new Toolbox(ws as unknown as Workspace) }
}

const settled = () => new Promise((done) => setTimeout(done))

beforeEach(() => void told.splice(0))

describe('choosing a tool', () => {
  test('a line: drawn point by point, with its hint', () => {
    const { tools, toolbox } = workspace()
    toolbox.choose('line')
    expect(tools.tool).toEqual({ mode: 'line', points: [] })
    expect(tools.hints.at(-1)).toMatch(/^Click to add points/)
    expect(toolbox.active).toBe('line')
  })

  test('a measured area and a line of sight: measurements', () => {
    const { tools, toolbox } = workspace()
    toolbox.choose('measure-area')
    expect(tools.tool).toEqual({ mode: 'area', points: [], properties: { kind: 'measure', measure: 'area' } })
    toolbox.choose('measure-sight')
    expect(tools.tool).toMatchObject({
      mode: 'line',
      max: 2,
      properties: { kind: 'measure', measure: 'sight' }
    })
    expect(toolbox.active).toBe('measure-sight')
  })

  test('range rings and a marker: placed by clicking', () => {
    const { tools, toolbox } = workspace()
    toolbox.choose('measure-rings')
    expect(tools.tool).toMatchObject({ mode: 'place', properties: { kind: 'measure', measure: 'rings' } })
    toolbox.choose('marker')
    expect(tools.tool).toEqual({ mode: 'place', properties: { kind: 'marker' } })
  })

  test('chosen again: back to Select', () => {
    const { tools, toolbox } = workspace()
    toolbox.choose('copy')
    expect(tools.tool).toEqual({ mode: 'copy' })
    toolbox.choose('copy')
    expect(tools.tool).toEqual({ mode: 'select' })
  })

  test('symbols and graphics: the picker, on their page; chosen again, closed', () => {
    const { toolbox } = workspace()
    toolbox.choose('symbol')
    expect(toolbox.paletteMode).toBe('symbols')
    toolbox.choose('graphic')
    expect(toolbox.paletteMode).toBe('graphics')
    toolbox.choose('graphic')
    expect(toolbox.paletteMode).toBeNull()
  })

  test("a group's button: its tool used last", () => {
    const { toolbox } = workspace()
    const measuring = TOOL_GROUPS.find((group) => group.tools.includes('measure-area'))!
    expect(toolbox.shownIn(measuring)).toBe(measuring.tools[0])
    toolbox.choose('measure-area')
    toolbox.choose('select')
    expect(toolbox.shownIn(measuring)).toBe('measure-area')
  })
})

describe('a pick in the picker', () => {
  const pick = async (sidc: string, geometry?: 'L') => {
    const { tools, toolbox } = workspace()
    toolbox.choose('symbol')
    await toolbox.picked({ sidc, name: 'It', geometry })
    expect(toolbox.paletteMode).toBeNull()
    return tools
  }

  test('a symbol: placed by clicking', async () => {
    expect((await pick('SFG')).tool).toEqual({ mode: 'place', properties: { kind: 'symbol', sidc: 'SFG' } })
  })

  test('an arrow: drawn along its path', async () => {
    expect((await pick('AXIS', 'L')).tool).toMatchObject({
      mode: 'graphic',
      min: 2,
      max: Infinity,
      axis: true
    })
  })

  test('a graphic of a fixed number of points: that many, said in the hint', async () => {
    const tools = await pick('THREE', 'L')
    expect(tools.tool).toMatchObject({ mode: 'graphic', min: 3, max: 3 })
    expect(tools.hints.at(-1)).toBe('"It": click 3 points on the map. Backspace: take back a point.')
  })

  test('a graphic of a thousand points or more: as many as wanted', async () => {
    expect((await pick('MANY', 'L')).tool).toMatchObject({ min: 2, max: Infinity })
  })

  test("one the library can't draw: said, no tool", async () => {
    const tools = await pick('NONE', 'L')
    expect(told).toEqual(['"It" can\'t be drawn yet.'])
    expect(tools.tool).toEqual({ mode: 'select' })
  })
})

describe('a picture', () => {
  test('picked from a file: uploaded, then placed by a click', async () => {
    const { tools, toolbox } = workspace()
    picture.file = new File([], 'map.png')
    toolbox.choose('image')
    await settled()
    expect(tools.tool).toMatchObject({ mode: 'place', properties: { kind: 'image', image: 'pic-1' } })
  })

  test('none picked: nothing', async () => {
    const { tools, toolbox } = workspace()
    picture.file = null
    toolbox.choose('image')
    await settled()
    expect(tools.tool).toEqual({ mode: 'select' })
  })
})
