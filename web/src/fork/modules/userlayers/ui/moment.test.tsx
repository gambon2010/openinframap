import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useChanges } from '../../../ui/react/use-changes.ts'
import type { FeatureProps } from '../model/model.ts'
import { Store } from '../state/store.ts'
import { MomentBar, MomentChoice } from './moment.tsx'
import type { Workspace } from './workspace.tsx'

const [MONDAY, TUESDAY, WEDNESDAY] = ['2026-12-28T10:00:00Z', '2026-12-29T10:00:00Z', '2026-12-30T10:00:00Z']
const at = (date: string) => Date.parse(date)

let store: Store
let choice: MomentChoice
let layer: string

const add = (name: string, dates: Partial<FeatureProps>, to = layer) =>
  store.addFeature(to, { type: 'Point', coordinates: [0, 0] }, { kind: 'marker', name, ...dates })

function Bar({ ws }: { ws: Workspace }) {
  useChanges(store)
  return <MomentBar ws={ws} />
}

beforeEach(() => {
  localStorage.clear()
  store = new Store()
  layer = store.createLayer('Plan')
  const ws = { store, timeline: { close: vi.fn() }, situations: { backToLive: vi.fn() }, update: () => {} }
  choice = new MomentChoice(ws as unknown as Workspace)
  render(<Bar ws={{ ...ws, choice } as unknown as Workspace} />)
})
afterEach(() => vi.useRealTimers())

test('it opens at the nearest date, and steps from one to the next', async () => {
  add('Bridge', { valid_from: MONDAY, valid_to: TUESDAY })
  add('Ferry', { valid_from: TUESDAY, valid_to: WEDNESDAY })
  vi.useFakeTimers({ now: at('2020-01-01T00:00:00Z'), toFake: ['Date'] })
  act(() => choice.open())
  expect(choice.moment).toBe(at(MONDAY))
  expect(screen.getByText('Begins: Bridge')).toBeDefined()
  await userEvent.click(screen.getByTitle('The next date (→)'))
  expect(screen.getByText('Begins: Ferry · Ends: Bridge')).toBeDefined()
  await userEvent.keyboard('{ArrowRight}{ArrowRight}')
  expect(choice.moment).toBe(at(WEDNESDAY)) // nothing after it
  await userEvent.click(screen.getByTitle('Show everything, whatever its dates'))
  expect(choice.moment).toBeNull()
  expect(screen.queryByText(/Ends/)).toBeNull()
})

test('played: each date in turn, then it stops; again from the start', () => {
  add('Bridge', { valid_from: MONDAY, valid_to: TUESDAY })
  vi.useFakeTimers()
  act(() => choice.choose(at(MONDAY)))
  act(() => choice.togglePlaying())
  expect(choice.moment).toBe(at(TUESDAY))
  act(() => void vi.advanceTimersByTime(1000))
  expect(choice.playing).toBe(false)
  act(() => choice.togglePlaying())
  expect(choice.moment).toBe(at(MONDAY))
  act(() => choice.close())
  expect(choice.playing).toBe(false)
})

test('a hidden layer has no say; nothing dated: how to', () => {
  const hidden = store.createLayer('Hidden')
  add('Elsewhere', { valid_from: MONDAY }, hidden)
  store.setHidden(hidden, true)
  act(() => choice.open())
  expect(screen.getByText(/Nothing shown has dates yet/)).toBeDefined()
})
