import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Look, Place } from './backend.ts'
import { PlaceView } from './place-view.tsx'
import { SavedPlaces } from './places.ts'
import { areaNamed } from './squares.ts'
import { Timeline } from './timeline.ts'

const AREA = '2136-1413-1'
const LOOKS: Record<string, Look> = {
  '2026-12-11': { clearness: 'clear', masked: 0, white: 0, covered: 100 },
  '2026-12-04': { clearness: 'cloudy', masked: 100, white: 100, covered: 100 },
  '2026-11-14': { clearness: 'partly', masked: 0, white: 86, covered: 100 }
}

let saved: Place[]
let sent: { method: string; path: string; body: unknown }[]

function answer(url: string, options?: RequestInit): unknown {
  const path = url.split('/satellite-dates/')[1]
  if (options?.method) {
    sent.push({ method: options.method, path, body: JSON.parse(String(options.body ?? 'null')) })
    return { id: 1 }
  }
  if (path === 'places') return { writable: true, places: saved }
  if (path.startsWith('passes'))
    return {
      name: 'Strasbourg',
      days: [{ day: '2026-12-29', cloud: 100 }, ...Object.keys(LOOKS).map((day) => ({ day, cloud: 41 }))]
    }
  return LOOKS[path.split('/')[2]]
}

beforeEach(() => {
  saved = []
  sent = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options?: RequestInit) => Response.json(answer(url, options)))
  )
})
afterEach(() => vi.unstubAllGlobals())

async function open(): Promise<SavedPlaces> {
  const places = new SavedPlaces()
  places.goTo(areaNamed(AREA))
  await places.refresh()
  render(<PlaceView area={areaNamed(AREA)} places={places} timeline={new Timeline()} />)
  return places
}

const tile = (day: RegExp) => screen.findByRole('button', { name: day })

it('asks nothing of the internet before being told to', async () => {
  await open()
  expect(vi.mocked(fetch).mock.calls.map(([url]) => String(url).split('/').at(-1))).toEqual(['places'])
})

it('shows the days worth choosing, the cloudy ones on demand', async () => {
  await open()
  await userEvent.click(screen.getByText('Look for images'))
  expect(await tile(/11 Dec|Dec 11/)).toBeTruthy()
  expect((await tile(/14 Nov|Nov 14/)).textContent).toContain('Clouds or snow')
  expect(screen.queryByRole('button', { name: /4 Dec 2026|Dec 4/ })).toBeNull()
  // The one never looked at (the whole image is clouds) and the one found cloudy.
  await userEvent.click(await screen.findByText('Show the 2 cloudy dates too'))
  expect(await tile(/29 Dec|Dec 29/)).toBeTruthy()
})

it('downloads the clear days into a new place named after its commune', async () => {
  await open()
  await userEvent.click(screen.getByText('Look for images'))
  await screen.findByText('Clouds or snow')
  await userEvent.click(screen.getByText('All the clear ones'))
  expect(screen.getByText('1 date, about 7 MB')).toBeTruthy()
  await userEvent.click(screen.getByText('Download'))
  expect(sent).toEqual([
    { method: 'POST', path: 'places', body: { name: 'Strasbourg', area: AREA, days: ['2026-12-11'] } }
  ])
})

it('says what a cut download left, and goes on with it', async () => {
  saved = [
    {
      ...{ id: 1, name: 'Port', area: AREA, days: ['2026-12-11'], missing: ['2026-11-14'] },
      ...{ bytes: 0, may_delete: true },
      download: { running: false, done: 0, total: 1, trouble: 'offline' }
    }
  ]
  await open()
  expect(screen.getByText('The images couldn’t be reached.')).toBeTruthy()
  await act(() => userEvent.click(screen.getByText('Go on')))
  expect(sent).toEqual([{ method: 'POST', path: 'places/1/days', body: { days: ['2026-11-14'] } }])
})
