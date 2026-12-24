import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { Map } from 'maplibre-gl'
import type { ForkContext } from '../../types.ts'

// The map's button, the PDF made.
const corner = vi.hoisted(() => ({ button: null as unknown }))
vi.mock('../../ui/map-button.tsx', async (original) => ({
  ...(await original<typeof import('../../ui/map-button.tsx')>()),
  addMapButton: (_map: unknown, node: unknown) => (corner.button = node)
}))
const printed = vi.hoisted(() => ({ asked: [] as Record<string, unknown>[], fails: false }))
vi.mock('./pdf.ts', () => ({
  printMap: (_map: unknown, options: Record<string, unknown>) => {
    printed.asked.push(options)
    return printed.fails ? Promise.reject(new Error('no memory')) : Promise.resolve()
  }
}))
vi.mock('../../services/legend.ts', () => ({ addLegend: () => {} }))

import print from './index.tsx'

const canvas = { clientWidth: 1000, clientHeight: 800 }
const map = {
  pitch: 30,
  getPitch() {
    return this.pitch
  },
  jumpTo(options: { pitch: number }) {
    this.pitch = options.pitch
  },
  getCanvas: () => canvas,
  getContainer: () => document.body,
  on: () => undefined,
  off: () => undefined
}

const panel = () => document.querySelector('.oim-print-panel')
const frame = () => document.querySelector<HTMLElement>('.oim-print-frame')
const title = () => screen.getByLabelText<HTMLInputElement>('Title')
const open = () => userEvent.click(screen.getByRole('button', { name: 'Print the map (PDF)' }))
const make = () => userEvent.click(screen.getByRole('button', { name: 'Make the PDF' }))

beforeEach(() => {
  localStorage.clear()
  printed.asked = []
  printed.fails = false
  map.pitch = 30
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: true, json: () => Promise.resolve({ name: 'Chris' }) }))
  print.init!({ map: map as unknown as Map } as ForkContext)
  render(corner.button as ReactNode)
})

describe('the print window', () => {
  test('opened by its button: the map flat, the frame shown, the title ready to be typed over', async () => {
    expect(panel()).toBeNull()
    await open()
    expect(panel()).not.toBeNull()
    expect(map.pitch).toBe(0)
    expect(frame()).not.toBeNull()
    expect(document.activeElement).toBe(title())
  })

  test('another orientation: the frame follows', async () => {
    await open()
    const landscape = parseFloat(frame()!.style.width) / parseFloat(frame()!.style.height)
    await userEvent.selectOptions(screen.getByLabelText('Orientation'), 'portrait')
    const portrait = parseFloat(frame()!.style.width) / parseFloat(frame()!.style.height)
    expect(landscape).toBeGreaterThan(1)
    expect(portrait).toBeLessThan(1)
  })

  test('closed with Escape: the frame gone; what was chosen kept for the next time', async () => {
    await open()
    await userEvent.selectOptions(screen.getByLabelText('Paper'), 'a3')
    await userEvent.keyboard('{Escape}')
    expect(panel()).toBeNull()
    expect(frame()).toBeNull()
    await open()
    expect(screen.getByLabelText<HTMLSelectElement>('Paper').value).toBe('a3')
  })

  test('the PDF made with what was chosen, signed by the account, the title remembered', async () => {
    await open()
    await act(async () => undefined)
    await userEvent.clear(title())
    await userEvent.type(title(), '  Molsheim  ')
    await userEvent.selectOptions(screen.getByLabelText('Paper'), 'a3')
    await userEvent.selectOptions(screen.getByLabelText('Orientation'), 'portrait')
    await userEvent.click(screen.getByLabelText('With a legend'))
    await make()
    expect(printed.asked).toEqual([
      { title: 'Molsheim', paper: 'a3', orientation: 'portrait', legend: false, author: 'Chris' }
    ])
    expect(panel()).toBeNull()
    expect(localStorage.getItem('oim-print-title')).toBe('Molsheim')
  })

  test('no title: the default one', async () => {
    await open()
    await userEvent.clear(title())
    await make()
    expect(printed.asked[0].title).toBe('Open Infrastructure Map')
  })

  test('failed: said in the window, which stays open, the button usable again', async () => {
    printed.fails = true
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await open()
    await make()
    expect(await screen.findByText("The PDF couldn't be made: no memory")).toBeTruthy()
    expect(panel()).not.toBeNull()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Make the PDF' }).disabled).toBe(false)
  })
})
