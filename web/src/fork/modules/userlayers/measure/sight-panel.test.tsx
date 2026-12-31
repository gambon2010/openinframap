import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { Map } from 'maplibre-gl'
import { Changes } from '../../../core/changes.ts'
import { measure } from '../kinds/measure.tsx'
import type { UserFeature } from '../model/model.ts'
import { connectSightPanel, openSightPanel } from './sight-panel.tsx'
import type { ProfilePoint, SightResult } from './sight.ts'

/** What was asked, and how to answer it. */
const asked = vi.hoisted(() => [] as { line: string; answer: (result: unknown) => void }[])
vi.mock('./sight.ts', async (original) => {
  const sight = await original<typeof import('./sight.ts')>()
  return {
    ...sight,
    sightAnswer: (from: number[], to: number[]) =>
      new Promise((answer) => asked.push({ line: [...from, ...to].join(','), answer }))
  }
})

const sample = (distance: number, height: number): ProfilePoint => [distance, height, true, 0, '', height]
const SEEN: SightResult = {
  target_seen: true,
  blocked_at: null,
  blocked_by: null,
  margin: 7.6,
  eye: 202,
  target_top: 202,
  obstacles_counted: true,
  through_trees: false,
  curvature: { coefficient: 0.87, earth_radius: 6371000 },
  profile: [sample(0, 200), sample(50, 190), sample(100, 200)]
}

const map = {
  getContainer: () => document.body,
  setPadding: vi.fn(),
  fitBounds: vi.fn(),
  easeTo: vi.fn(),
  getSource: () => undefined,
  getLayer: () => undefined,
  addSource: vi.fn(),
  addLayer: vi.fn()
}

const sightLine = (to: [number, number], properties = {}): UserFeature => ({
  type: 'Feature',
  id: 'line',
  geometry: { type: 'LineString', coordinates: [[0, 0], to] },
  properties: { kind: 'measure', measure: 'sight', ...properties }
})

let stored: UserFeature | undefined
const changes = new Changes()
connectSightPanel({
  map: map as unknown as Map,
  item: (id) => (stored?.id === id ? stored : undefined),
  changes
})

const panel = () => document.querySelector('.oim-ul-sight-panel')
const lines = () => asked.map(({ line }) => line)
const answer = (result: SightResult | null) => act(async () => asked.at(-1)!.answer(result))
const store = (item: UserFeature | undefined) =>
  act(() => {
    stored = item
    changes.notify()
  })

const updated = vi.fn()

beforeEach(() => {
  asked.splice(0)
  vi.clearAllMocks()
  stored = sightLine([1, 1])
  act(() => openSightPanel('line', updated))
})

describe("a line of sight's profile follows its line", () => {
  test('moved: asked again, a spinner meanwhile over the last chart, faded', async () => {
    expect(lines()).toEqual(['0,0,1,1'])
    await answer(SEEN)
    expect(panel()?.querySelector('.oim-ul-sight-verdict')?.textContent).toBe('Seen (8 m clear)')
    store(sightLine([2, 1]))
    expect(lines()).toEqual(['0,0,1,1', '0,0,2,1'])
    expect(panel()?.querySelector('.oim-spinner')).not.toBeNull()
    expect(panel()?.querySelector('.asking .oim-ul-sight-chart')).not.toBeNull()
  })

  test('another change in My layers: not asked again', () => {
    store(sightLine([1, 1], { notes: 'from the roof' }))
    expect(lines()).toEqual(['0,0,1,1'])
  })

  test('renamed: its title too', () => {
    store(sightLine([1, 1], { name: 'Hill to mast' }))
    expect(screen.getByRole('dialog', { name: 'Hill to mast' })).toBe(panel())
  })

  test('deleted: the panel closes, the map has its width back', () => {
    store(undefined)
    expect(panel()).toBeNull()
    expect(map.easeTo).toHaveBeenCalledWith({ padding: { top: 0, bottom: 0, left: 0, right: 0 } })
  })

  test('opened for the same line again: one panel', () => {
    act(() => openSightPanel('line', updated))
    expect(document.querySelectorAll('.oim-ul-sight-panel')).toHaveLength(1)
    expect(map.easeTo).not.toHaveBeenCalled()
  })
})

describe('in the panel', () => {
  test('no terrain, or no answer: says which', async () => {
    await answer({ ...SEEN, target_seen: null })
    expect(panel()?.textContent).toContain('No terrain here: no answer.')
    store(sightLine([2, 1]))
    await answer(null)
    expect(panel()?.textContent).toContain("The server didn't answer.")
  })

  test('pointing at the chart: the place said, and marked on the map', async () => {
    await answer(SEEN)
    const readout = () => panel()?.querySelector('.oim-ul-sight-readout')?.textContent
    expect(readout()).toMatch(/^Point at the chart/)
    await userEvent.keyboard('{ArrowLeft}')
    expect(readout()).toMatch(/ground 200 m/)
    expect(map.addSource.mock.calls[0][1].data.features[0].geometry.coordinates).toEqual([1, 1])
  })

  test('a height changed: kept on the line, a negative one not', async () => {
    const eyes = screen.getByRole('spinbutton', { name: /Eyes above/ })
    await userEvent.clear(eyes)
    await userEvent.type(eyes, '-3')
    await userEvent.tab()
    expect(updated).not.toHaveBeenCalled()
    await userEvent.clear(eyes)
    await userEvent.type(eyes, '12')
    await userEvent.tab()
    expect(updated.mock.calls).toEqual([[{ observer: 12 }]])
  })
})

test("its card: the answer in words once it comes, and the profile's button", async () => {
  asked.splice(0)
  render(
    measure.card!(
      sightLine([3, 3]),
      () => {},
      () => {}
    )
  )
  expect(screen.getAllByText('Looking at the terrain…').length).toBeGreaterThan(0)
  await answer(SEEN)
  expect(screen.getByText('Seen (8 m clear)')).not.toBeNull()
  expect(screen.getByRole('button', { name: 'Open the profile' })).not.toBeNull()
})
