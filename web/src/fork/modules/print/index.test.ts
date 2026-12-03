import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { Map } from 'maplibre-gl'
import type { ForkContext } from '../../types.ts'

// The map's button (its click), the frame on the map, the PDF made.
const button = vi.hoisted(() => ({ click: () => {} }))
vi.mock('../../ui/map-button.ts', () => ({
  addMapButton: (_map: unknown, options: { onclick: () => void }) => (button.click = options.onclick)
}))
const frame = vi.hoisted(() => ({ shown: 0, hidden: 0, updated: 0 }))
vi.mock('./frame.ts', () => ({
  PrintFrame: class {
    show = () => frame.shown++
    hide = () => frame.hidden++
    update = () => frame.updated++
  }
}))
const printed = vi.hoisted(() => ({ asked: [] as Record<string, unknown>[], fails: false }))
vi.mock('./pdf.ts', () => ({
  printMap: (_map: unknown, options: Record<string, unknown>) => {
    printed.asked.push(options)
    return printed.fails ? Promise.reject(new Error('no memory')) : Promise.resolve()
  }
}))
vi.mock('../../services/legend.ts', () => ({ addLegend: () => {} }))

import print from './index.ts'

const map = {
  pitch: 30,
  getPitch() {
    return this.pitch
  },
  jumpTo(options: { pitch: number }) {
    this.pitch = options.pitch
  }
}

const panel = () => document.querySelector<HTMLElement>('.oim-print-panel')!
const field = <T extends HTMLElement>(selector: string) => panel().querySelector<T>(selector)!
const settle = () => new Promise((done) => setTimeout(done))

beforeEach(() => {
  document.body.innerHTML = ''
  localStorage.clear()
  Object.assign(frame, { shown: 0, hidden: 0, updated: 0 })
  printed.asked = []
  printed.fails = false
  map.pitch = 30
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: true, json: () => Promise.resolve({ name: 'Chris' }) }))
  print.init!({ map: map as unknown as Map } as ForkContext)
})

describe('the print window', () => {
  test('opened by its button: the map flat, the frame shown', () => {
    button.click()
    expect(panel().classList.contains('visible')).toBe(true)
    expect(map.pitch).toBe(0)
    expect(frame.shown).toBe(1)
  })

  test('another paper or orientation: the frame follows', () => {
    const paper = field<HTMLSelectElement>('select')
    paper.value = 'a3'
    paper.onchange!(new Event('change'))
    expect(frame.updated).toBe(1)
  })

  test('closed with Escape: the frame hidden', async () => {
    button.click()
    panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await settle()
    expect(panel().classList.contains('visible')).toBe(false)
    expect(frame.hidden).toBeGreaterThan(0)
  })

  test('the PDF made with what was chosen, signed by the account, the title remembered', async () => {
    button.click()
    await settle()
    field<HTMLInputElement>('input[type=text]').value = '  Molsheim  '
    const [paper, orientation] = panel().querySelectorAll('select')
    paper.value = 'a3'
    orientation.value = 'portrait'
    field<HTMLInputElement>('input[type=checkbox]').checked = false
    field<HTMLButtonElement>('.oim-print-make').click()
    await settle()
    expect(printed.asked).toEqual([
      { title: 'Molsheim', paper: 'a3', orientation: 'portrait', legend: false, author: 'Chris' }
    ])
    expect(panel().classList.contains('visible')).toBe(false)
    expect(localStorage.getItem('oim-print-title')).toBe('Molsheim')
  })

  test('no title: the default one', async () => {
    button.click()
    field<HTMLInputElement>('input[type=text]').value = ' '
    field<HTMLButtonElement>('.oim-print-make').click()
    await settle()
    expect(printed.asked[0].title).toBe('Open Infrastructure Map')
  })

  test('failed: said in the window, which stays open, the button usable again', async () => {
    printed.fails = true
    vi.spyOn(console, 'error').mockImplementation(() => {})
    button.click()
    field<HTMLButtonElement>('.oim-print-make').click()
    await settle()
    expect(field('.oim-print-status').textContent).toBe("The PDF couldn't be made: no memory")
    expect(panel().classList.contains('visible')).toBe(true)
    expect(field<HTMLButtonElement>('.oim-print-make').disabled).toBe(false)
  })
})
