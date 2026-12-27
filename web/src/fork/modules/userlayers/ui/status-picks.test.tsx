// Several things given a status at once (status-picks.tsx, status-set.ts), on a real store.
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { Changes } from '../../../core/changes.ts'
import { PickedThings, type Thing } from '../map/tools/pick-things.ts'
import { Store } from '../state/store.ts'
import { PicksCard } from './status-picks.tsx'
import type { StatusContext } from './status-set.ts'

class FakeWorkspace extends Changes {
  isOpen = true
  canPublish = () => false
  map = {}
  tools = { picked: new PickedThings(), activeLayer: () => this.store.activeLayer!, setTool: vi.fn() }
  constructor(readonly store: Store) {
    super()
    store.onChange(() => this.notify())
  }
}

class Display extends Changes {
  shown = () => true
  show = () => {}
}

const thing = (sourceLayer: string, id: number, name?: string): Thing => ({
  about: { layer: sourceLayer, id },
  feature: {
    layer: { id: sourceLayer },
    sourceLayer,
    properties: { osm_id: id, ...(name ? { name } : {}) },
    geometry: { type: 'Point', coordinates: [id, 0] }
  } as unknown as MapGeoJSONFeature
})

let store: Store
let ws: FakeWorkspace

beforeEach(() => {
  localStorage.clear()
  // Out of reach: the shapes on screen, no pylon numbers.
  vi.stubGlobal('fetch', async () => ({ ok: false }))
  store = new Store()
  store.createLayer('Ours')
  ws = new FakeWorkspace(store)
  const context = {
    ws,
    display: new Display(),
    titleOf: ({ layer, properties }: Thing['feature']) => properties.name ?? layer.id
  } as unknown as StatusContext
  render(<PicksCard context={context} />)
  act(() => ws.tools.picked.add([thing('hospital', 1, 'North'), thing('hospital', 2), thing('bunker', 3)]))
})
afterEach(() => vi.unstubAllGlobals())

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name })
const said = () =>
  [...store.layers.get(store.activeLayer!)!.features.values()].map(({ properties: { name, status } }) => [
    name,
    status?.state,
    Boolean(status?.unconfirmed)
  ])

test('one state for all, in one undo step; then not confirmed, then taken off', async () => {
  expect(screen.getByText('3 things picked')).toBeTruthy()
  await userEvent.click(button('Damaged'))
  expect(said()).toEqual([
    ['North', 'damaged', false],
    ['hospital', 'damaged', false],
    ['bunker', 'damaged', false]
  ])
  await userEvent.click(screen.getByRole('checkbox'))
  expect(said().every(([, , unconfirmed]) => unconfirmed)).toBe(true)
  act(() => store.undo())
  act(() => store.undo())
  expect(said()).toEqual([])
  act(() => store.redo())
  await userEvent.click(button('Remove their status'))
  expect(said()).toEqual([])
})

test('those that had one are changed, not doubled; a locked one stays', async () => {
  await userEvent.click(button('Damaged'))
  const layer = store.layers.get(store.activeLayer!)!
  const [first] = layer.features.values()
  act(() => store.updateFeature(layer.id, { ...first, properties: { ...first.properties, locked: true } }))
  await userEvent.click(button('Destroyed'))
  expect(said().map(([, state]) => state)).toEqual(['damaged', 'destroyed', 'destroyed'])
  // They differ: no state lit, no rows for all.
  expect(screen.queryAllByRole('button', { pressed: true })).toEqual([])
  expect(screen.queryByRole('checkbox')).toBeNull()
  await userEvent.click(button('Remove their status'))
  expect(said().map(([name]) => name)).toEqual(['North'])
})

test('a kind taken out', async () => {
  await userEvent.click(button(/hospital · 2/))
  expect(screen.getByText('1 thing picked')).toBeTruthy()
  await userEvent.click(button(/bunker · 1/))
  expect(button('Damaged').closest('fieldset')?.disabled).toBe(true)
})
