import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { closeContextMenu } from '../../../ui/context-menu.tsx'
import { useChanges } from '../../../ui/react/use-changes.ts'
import type { SavedChange } from '../model/model.ts'
import type { Situation } from '../state/api.types.ts'
import { Playback } from '../state/playback.ts'
import { Store } from '../state/store.ts'
import { pastItemMenu, putLayerBackEntry } from './put-back.ts'
import { SituationBanner, Situations } from './situations.tsx'
import { TimelineBar } from './timeline-bar.tsx'
import { Timeline } from './timeline.ts'
import type { Workspace } from './workspace.tsx'

const at = (minute: number) => new Date(Date.UTC(2026, 11, 28, 10, minute)).toISOString()

function change(id: number, minute: number, author: string, more: Partial<SavedChange>): SavedChange {
  const saved_at = at(minute)
  const what = { op: 'layer_create' as const, layer_id: 'units', feature_id: null, after: null }
  return { id, author, saved_at, made_at: saved_at, ...what, ...more }
}
const marker = (name: string) => ({
  type: 'Feature' as const,
  geometry: { type: 'Point' as const, coordinates: [7, 48] },
  properties: { kind: 'marker' as const, name }
})

// Ann makes a layer with an item, then renames it; an hour later Bob makes a layer.
const LOG = [
  change(1, 0, 'Ann', { after: { name: 'Units', style: {} } }),
  change(2, 1, 'Ann', { op: 'feature_create', feature_id: 'f', after: marker('Alpha') }),
  change(3, 10, 'Ann', { op: 'feature_update', feature_id: 'f', after: marker('Bravo') }),
  change(4, 70, 'Bob', { layer_id: 'plans', after: { name: 'Plans', style: {} } })
]

let kept: Situation[]
const sent: { method?: string; body: Record<string, unknown> }[] = []

/** The history, and situations kept as the server does. */
function answer(url: string, init?: RequestInit): unknown {
  if (url.includes('/history')) return { changes: LOG, access: { units: 'owner', plans: 'view' } }
  if (!url.includes('/situations')) return {}
  if (!init?.method) return { situations: kept }
  const body = JSON.parse(String(init.body)) as Record<string, unknown>
  sent.push({ method: init.method, body })
  if (init.method === 'POST') {
    const made = situation(9, String(body.name), Number(body.change_id), body.layers as string[])
    kept = [...kept, made]
    return made
  }
  const id = Number(url.split('/').at(-1))
  const removed_at = 'removed' in body ? (body.removed ? at(90) : null) : undefined
  kept = kept.map((each) => (each.id === id ? ({ ...each, ...body, removed_at } as Situation) : each))
  return kept.find((each) => each.id === id)
}

const situation = (id: number, name: string, change_id: number, layers: string[] | null): Situation => ({
  id,
  name,
  change_id,
  layers,
  author: 'Ann',
  created_at: at(0),
  at: at(0),
  moment: null,
  removed_at: null,
  removed_by: null,
  may_change: true
})

let store: Store
let ws: Workspace
const drawn = vi.fn()

function Shown() {
  useChanges(store)
  return (
    <>
      <TimelineBar ws={ws} />
      <SituationBanner ws={ws} />
    </>
  )
}

const step = () => document.querySelector('.oim-time-bar-step')?.textContent ?? ''
const press = (name: RegExp) => userEvent.click(screen.getByRole('button', { name }))
const shownLayers = () => {
  const { layers, hidden } = store.shown
  return [...layers.values()].filter((layer) => !hidden.has(layer.id)).map((layer) => layer.name)
}

beforeEach(async () => {
  localStorage.clear()
  sent.length = 0
  drawn.mockClear()
  kept = [situation(1, 'Noon', 2, ['units'])]
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    return new Response(JSON.stringify(answer(url, init)))
  })
  store = new Store()
  const parts = {
    store,
    playback: new Playback(),
    tools: { setTool: vi.fn(), select: vi.fn() },
    renderer: { select: vi.fn(), selectAll: drawn },
    map: { getBounds: () => ({ contains: () => true }), getZoom: () => 10, easeTo: vi.fn() },
    toolbox: { closePicker: vi.fn() },
    choice: { close: vi.fn() },
    sender: { draft: false, publish: async () => true },
    run: (_label: string, task: () => Promise<void>) => task().then(() => store.notify()),
    update: () => store.notify()
  }
  ws = parts as unknown as Workspace
  Object.assign(ws, { situations: new Situations(ws), timeline: new Timeline(ws) })
  render(<Shown />)
  await act(() => ws.timeline.open())
})
afterEach(() => {
  act(() => {
    closeContextMenu()
    ws.timeline.close()
  })
  vi.unstubAllGlobals()
})

test('opened on the present, back by pieces of work, then change by change', async () => {
  expect(step()).toContain('Bob: Made the layer "Plans"')
  await press(/^◀$/)
  expect(step()).toMatch(/Ann: Changed .*"Bravo": name$/)
  await press(/^◀$/)
  expect(step()).toContain('Ann: 2 changes in Units')
  expect(drawn).toHaveBeenLastCalledWith([expect.objectContaining({ id: 'f' })])
  await press(/Change by change/)
  expect(step()).toContain('2/2 · Ann: Added')
  await userEvent.keyboard('{ArrowLeft}')
  expect(step()).toContain('1/2 · Ann: Made the layer "Units"')
  await press(/^◀$/)
  expect(step()).toBe('Before the first change')
})

test('the slider goes by time', () => {
  // 2 minutes before the first, 1, 9, then the hour as half an hour.
  const slider = screen.getByRole<HTMLInputElement>('slider')
  expect(Number(slider.max)).toBe((2 + 1 + 9 + 30) * 60_000)
  fireEvent.change(slider, { target: { value: String(20 * 60_000) } })
  expect(ws.timeline.position).toBe(3)
})

test('a situation shows its own layers; elsewhere, what you had', async () => {
  act(() => store.setHidden('units', true))
  await press(/⚑ ?Noon/)
  expect(shownLayers()).toEqual(['Units'])
  expect(screen.getByRole('status').textContent).toContain('Viewing Noon')
  await press(/^⏭$/)
  expect(screen.queryByRole('status')).toBeNull()
  expect(shownLayers()).toEqual(['Plans'])
  await press(/^×$/)
  expect(store.view.live).toBe(true)
  expect(store.hidden.size).toBe(0)
})

test('any moment is named, with the layers shown then', async () => {
  await press(/^◀$/)
  await press(/Name this moment/)
  const name = await screen.findByRole('textbox')
  await userEvent.clear(name)
  await userEvent.type(name, 'Before Bob{Enter}')
  await waitFor(() => expect(ws.situations.viewing?.name).toBe('Before Bob'))
  expect(sent).toEqual([
    { method: 'POST', body: { name: 'Before Bob', change_id: 3, moment: null, layers: ['units'] } }
  ])
})

test('a situation removed is put aside, and brought back from the list', async () => {
  fireEvent.contextMenu(screen.getByRole('button', { name: /⚑ ?Noon/ }))
  await press(/Remove \(/)
  await waitFor(() => expect(screen.queryByRole('button', { name: /⚑ ?Noon/ })).toBeNull())
  await press(/Situations/)
  fireEvent.click(screen.getByText('Bring back "Noon"'))
  await waitFor(() => expect(screen.getByRole('button', { name: /⚑ ?Noon/ })).toBeDefined())
  expect(sent.map(({ body }) => body)).toEqual([{ removed: true }, { removed: false }])
})

test('an item, or a whole layer, is put back as it was, back on the present', async () => {
  await press(/^◀$/)
  await press(/^◀$/)
  const { layers } = store.shown
  const units = layers.get('units')!
  const [, itemEntry] = pastItemMenu(ws, units.features.get('f')!, 'units')
  expect(itemEntry).toMatchObject({ disabled: true, label: expect.stringContaining('put the layer back') })
  const entry = putLayerBackEntry(ws, units)
  act(() => entry.run?.())
  await userEvent.click(await screen.findByRole('button', { name: 'Put it back' }))
  await waitFor(() => expect(store.view.live).toBe(true))
  expect(store.layers.get('units')?.features.get('f')?.properties.name).toBe('Alpha')
  act(() => store.undo())
  expect(store.layers.has('units')).toBe(false)
})
