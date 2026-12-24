import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { debugMode } from '../../services/debug-mode.ts'
import { ElectedCard, mandateText } from './elected.tsx'
import type { ElectedMandate, ElectedPerson } from './elected.types.ts'

const mandate = (more: Partial<ElectedMandate> = {}): ElectedMandate => ({
  kind: 'cm',
  office: 'Maire',
  area: 'Molsheim',
  area_code: '67300',
  town: 'Molsheim',
  since: '2026-03-22',
  list: { name: 'Molsheim Ensemble', label: 'Divers centre', label_code: 'LDVC', votes_pct: 65.58, round: 1 },
  ...more
})

describe('mandateText', () => {
  afterEach(() => debugMode.set(false))

  test('the office, the commune, since when, the list it was won on', () => {
    expect(mandateText(mandate())).toBe(
      'Maire, Molsheim, since 2026 · Molsheim Ensemble (Divers centre, 65.6%)'
    )
  })

  test('a mandate without an office by what it is, by what it is for', () => {
    const councillor = mandate({ kind: 'epci', office: null, area: 'Cc De Molsheim-Mutzig', list: null })
    expect(mandateText(councillor)).toBe('Community councillor, Cc De Molsheim-Mutzig, since 2026')
  })

  test('a list without a label or share: its name alone', () => {
    const list = { name: 'Molsheim Ensemble', label: null, label_code: null, votes_pct: null, round: 1 }
    expect(mandateText(mandate({ since: null, list }))).toBe('Maire, Molsheim · Molsheim Ensemble')
  })

  test("debug on: the register's file", () => {
    debugMode.set(true)
    expect(mandateText(mandate({ list: null }))).toBe('Maire, Molsheim, since 2026 (cm)')
  })
})

describe('the card', () => {
  afterEach(() => vi.unstubAllGlobals())

  const person: ElectedPerson = {
    name: 'Laurent FURST',
    born: '1965',
    profession: 'Cadre de la fonction publique',
    mandates: [mandate({ list: null }), mandate({ kind: 'epci', office: null, area: 'Cc X', list: null })]
  }

  test("asked by the person's key, their mandates a line each", async () => {
    const fetched = vi.fn<(url: string) => Promise<unknown>>(async () => ({
      ok: true,
      json: async () => person
    }))
    vi.stubGlobal('fetch', fetched)
    const { container } = render(<ElectedCard name="Laurent FURST" person="5f1e" />)
    expect(screen.getByRole('heading', { name: 'Laurent FURST' })).toBeTruthy()
    await screen.findByRole('heading', { name: 'Mandates' })
    expect(fetched.mock.calls[0][0]).toMatch(/\/elected\/person\/5f1e$/)
    const text = (what: string) => [...container.querySelectorAll(what)].map((found) => found.textContent)
    expect(text('tr')).toEqual(['Born1965', 'ProfessionCadre de la fonction publique'])
    expect(text('li')).toEqual(['Maire, Molsheim, since 2026', 'Community councillor, Cc X, since 2026'])
  })
})
