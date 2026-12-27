import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Map } from 'maplibre-gl'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { makeLayer, openResult } from '../../services/requests.ts'
import { DirectoryPanel } from './panel.tsx'
import { Directory } from './state.ts'

const FOUND = {
  count: 2304,
  unplaced: 0,
  bounds: [7, 48, 8, 49],
  departements: [
    { code: '59', name: 'Nord', count: 1800 },
    { code: '67', name: 'Bas-Rhin', count: 504 }
  ]
}
const BAKERY = {
  type: 'feature',
  kind: 'company',
  name: 'AU BON PAIN',
  subtype: 'Boulangerie',
  geometry: { coordinates: [7.75, 48.58] },
  company: { siret: '33015351100028', address: '1 rue du Four, 67000 Strasbourg', closed: null }
}
const ANSWERS: Record<string, unknown> = {
  found: FOUND,
  page: { count: 1, results: [BAKERY] },
  areas: [{ area: 'commune:67482', name: 'Strasbourg', within: 'Bas-Rhin' }],
  choices: {
    activities: [{ code: '10.71C', label: 'Boulangerie' }],
    legal_forms: [],
    roles: [],
    political_labels: []
  }
}

let asked: string[]
const map = {
  getCenter: () => ({ lng: 7.75, lat: 48.58 }),
  getBounds: () => ({
    toArray: () => [
      [7, 48],
      [8, 49]
    ],
    contains: () => true
  }),
  on: vi.fn(),
  off: vi.fn(),
  fitBounds: vi.fn(),
  flyTo: vi.fn()
}

beforeEach(() => {
  asked = []
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url)
    const [, path] = /directory\/(\w+)/.exec(url)!
    return { ok: true, json: async () => ANSWERS[path] }
  })
})
afterEach(() => vi.unstubAllGlobals())

function panel() {
  const directory = new Directory()
  render(<DirectoryPanel directory={directory} map={map as unknown as Map} onClose={vi.fn()} />)
  return directory
}

test('a name is searched once typing pauses, not each letter', async () => {
  const directory = panel()
  await userEvent.type(screen.getByRole('searchbox', { name: 'Name' }), 'paul')
  expect(asked.filter((url) => url.includes('/found'))).toEqual([])
  await screen.findByText('2,304 companies')
  expect(directory.filters).toEqual({ name: 'paul' })
  expect(asked.filter((url) => url.includes('/found'))).toHaveLength(1)
})

test('a town is picked by typing some of it, and taken out by its chip', async () => {
  const directory = panel()
  const where = screen.getByRole('combobox', { name: 'Where' })
  await userEvent.type(where, 'stras')
  await userEvent.click(await screen.findByRole('option', { name: /Strasbourg/ }))
  expect(directory.filters).toEqual({ area: 'commune:67482' })
  expect((where as HTMLInputElement).value).toBe('')
  await userEvent.click(screen.getByRole('button', { name: 'Remove Strasbourg' }))
  expect(directory.filters).toEqual({})
})

test('many found: the départements with the most, one click to keep to it', async () => {
  const directory = panel()
  act(() => directory.set('name', 'paul'))
  await userEvent.click(await screen.findByRole('button', { name: 'Nord 1,800' }))
  expect(directory.filters.area).toBe('departement:59')
  expect(directory.nameOf('area', 'departement:59')).toBe('Nord')
})

test('the list: a line opens the card; copied, a marker each in a new layer', async () => {
  const opened = vi.fn()
  const copied = vi.fn()
  openResult.answer(opened)
  makeLayer.answer(copied)
  ANSWERS.found = { ...FOUND, count: 1 }
  const directory = panel()
  act(() => directory.set('name', 'pain'))
  await userEvent.click(await screen.findByRole('button', { name: 'List' }))
  await userEvent.click(await screen.findByRole('button', { name: /AU BON PAIN/ }))
  expect(opened.mock.calls[0][0]).toMatchObject({ name: 'AU BON PAIN', latitude: 48.58 })
  await userEvent.click(screen.getByRole('button', { name: 'Copy to My layers' }))
  await vi.waitFor(() => expect(copied).toHaveBeenCalled())
  expect(copied.mock.calls[0][0]).toEqual({
    name: '“pain”',
    points: [
      {
        name: 'AU BON PAIN',
        notes: 'Boulangerie\n1 rue du Four, 67000 Strasbourg\nSIRET 33015351100028',
        lon: 7.75,
        lat: 48.58
      }
    ]
  })
  ANSWERS.found = FOUND
})

test('a period that is none is outlined, not searched', async () => {
  const directory = panel()
  const from = screen.getByRole('textbox', { name: 'Opened, from' })
  await userEvent.type(from, '59')
  await userEvent.tab()
  expect(from.getAttribute('aria-invalid')).toBe('true')
  expect(directory.filters).toEqual({})
  await userEvent.clear(from)
  await userEvent.type(from, '03/2010')
  await userEvent.tab()
  expect(directory.filters).toEqual({ opened: '2010-03..' })
})

test('from companies to people and back: the filters stay', async () => {
  const directory = panel()
  act(() => directory.set('name', 'paul'))
  await screen.findByText('2,304 companies')
  ANSWERS.found = { ...FOUND, unplaced: 12 }
  await userEvent.click(screen.getByRole('button', { name: 'People' }))
  await screen.findByText('2,304 people')
  expect(screen.getByText(/12 not on the map/)).toBeTruthy()
  expect(directory.filters).toEqual({ name: 'paul', people: 'work' })
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Shown' }), 'Where they live')
  expect(directory.filters.people).toBe('home')
  await userEvent.click(screen.getByRole('button', { name: 'Companies' }))
  expect(directory.filters).toEqual({ name: 'paul' })
  ANSWERS.found = FOUND
})

test('many people at home: kept to a département they live in', async () => {
  const directory = panel()
  act(() => directory.replace({ filters: { people: 'home', person: 'martin' }, names: {} }))
  await screen.findByText('To find fewer: Born, Role, Activity.')
  await userEvent.click(screen.getByRole('button', { name: 'Nord 1,800' }))
  expect(directory.filters.home).toBe('departement:59')
})

test('at least so many companies: a whole number only', async () => {
  const directory = panel()
  act(() => directory.replace({ filters: { people: 'work' }, names: {} }))
  const runs = screen.getByRole('spinbutton', { name: 'Runs at least' })
  await userEvent.type(runs, '-2')
  await userEvent.tab()
  expect(directory.filters.runs).toBeUndefined()
  await userEvent.type(runs, '3')
  await userEvent.tab()
  expect(directory.filters.runs).toBe('3')
})
