// The other computers' window (computers.tsx, linked-computer.tsx), a layer shared with one
// (shared-computers.tsx) and what's to check (to-check.tsx), on a backend's answers.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Computers, LinkedComputer } from '../state/computers.ts'
import { type Mark, ToCheck } from '../state/to-check.ts'
import { ComputersWindow } from './computers.tsx'
import { SharedComputers } from './shared-computers.tsx'
import { ToCheckWindow } from './to-check.tsx'
import type { Workspace } from './workspace.tsx'

const LAPTOP: LinkedComputer = {
  id: 'b',
  name: 'Laptop 2',
  address: '',
  confirmed: true,
  code: '1234 5678',
  last_heard: null,
  clock_ahead_seconds: 0,
  trouble: null,
  layers: [],
  offers: []
}

const windowWith = (computer: Partial<LinkedComputer>, may_link = true): Computers => ({
  me: { name: 'Desk', address: '', text: 'openinframap-link:abc' },
  may_link,
  computers: [{ ...LAPTOP, ...computer }]
})

/** What was asked of the backend, and what it answers by address. */
let asked: [method: string, url: string, body: unknown][]
let answers: Record<string, unknown>

beforeEach(() => {
  asked = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    asked.push([init?.method ?? 'GET', url, init?.body && JSON.parse(String(init.body))])
    return new Response(JSON.stringify(answers[url]))
  })
})
afterEach(() => vi.unstubAllGlobals())

const showWindow = async (now: Computers) => {
  answers = { '/userdata/computers': now, '/userdata/computers/b': now }
  answers['/userdata/computers/b/layers/L'] = now
  render(<ComputersWindow onOpened={() => {}} />)
  await screen.findByText('Laptop 2')
}

test('nothing is shared before the two codes were compared', async () => {
  await showWindow(windowWith({ confirmed: false }))
  screen.getByText('1234 5678')
  expect(screen.queryByText(/Save a file/)).toBeNull()
  fireEvent.click(screen.getByText('The codes are the same'))
  expect(asked.at(-1)).toEqual(['PATCH', '/userdata/computers/b', { confirmed: true }])
})

test('a layer offered is accepted, one not there yet is said', async () => {
  const layers = [{ id: 'M', name: 'Bridges', received: false, waiting: true }]
  await showWindow(windowWith({ layers, offers: [{ id: 'L', name: 'Units', level: 'view' }] }))
  screen.getByText('Shared: Bridges (not there yet)')
  screen.getByText('Would like to share "Units", to view.')
  fireEvent.click(screen.getByText('Accept'))
  expect(asked.at(-1)).toEqual(['POST', '/userdata/computers/b/layers/L', { accept: true }])
})

test('without the right to link, the layers and files but no links', async () => {
  const layers = [{ id: 'M', name: 'Bridges', received: false, waiting: false }]
  await showWindow(windowWith({ layers }, false))
  screen.getByText('Save a file for it')
  expect(screen.queryByText('End the link')).toBeNull()
  expect(screen.queryByText('Link it')).toBeNull()
})

test('none linked, without the right to link: who can is said', async () => {
  answers = { '/userdata/computers': { ...windowWith({}, false), computers: [] } }
  render(<ComputersWindow onOpened={() => {}} />)
  await screen.findByText(/an admin of this computer can link one/)
})

test('why the network failed, and a clock ahead, are said', async () => {
  await showWindow(
    windowWith({ address: 'https://b', trouble: "It can't be reached", clock_ahead_seconds: 600 })
  )
  screen.getByText("It can't be reached")
  screen.getByText(/10 minutes ahead/)
})

test('a layer is shared with a linked computer; one that comes from there can only be stopped', async () => {
  const url = '/userdata/layers/L/computers'
  const laptop = { id: 'b', name: 'Laptop 2', level: null, received: false }
  answers = { [url]: { computers: [laptop, { id: 'c', name: 'Desk', level: 'modify', received: true }] } }
  render(<SharedComputers layerId="L" />)
  fireEvent.change(await screen.findByLabelText('Laptop 2'), { target: { value: 'view' } })
  expect(asked.at(-1)).toEqual(['PUT', url, { computer: 'b', level: 'view' }])
  expect(screen.queryByLabelText('Desk')).toBeNull()
  fireEvent.click(screen.getByText('Stop'))
  expect(asked.at(-1)).toEqual(['PUT', url, { computer: 'c', level: null }])
})

test('what two computers changed: both values, and the other put back', async () => {
  const mark: Mark = {
    id: 7,
    layer_id: 'L',
    feature_id: 'f',
    field: 'properties.name',
    kept: 'Charlie',
    other: 'Bravo',
    kept_by: 'Alex (Laptop 2)',
    other_by: 'Sam'
  }
  answers = { '/userdata/to-check': { items: [mark], offers: 0 }, '/userdata/to-check/7': { ok: true } }
  const toCheck = new ToCheck()
  const ws = { toCheck, store: { layers: new Map() } } as unknown as Workspace
  render(<ToCheckWindow ws={ws} />)
  expect(screen.queryByRole('dialog')).toBeNull()
  void toCheck.load()
  fireEvent.click(await screen.findByText('1 change to check, made on two computers'))
  screen.getByText('Alex (Laptop 2)')
  screen.getByText('Bravo')
  answers['/userdata/to-check'] = { items: [], offers: 0 }
  fireEvent.click(screen.getByText('Put the other back'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(asked).toContainEqual(['POST', '/userdata/to-check/7', { put_back: true }])
})
