import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import depots from './index.tsx'
import { depotCard } from './card.tsx'
import { DEPOTS_LAYER, USES, iconOf } from './depots.constants.ts'
import { mayStore, labelOfUse } from './words.ts'

/** A depot's card's rows, by their labels. */
function rows(properties: Record<string, unknown>): Record<string, string> {
  const feature = { layer: { id: DEPOTS_LAYER }, properties } as unknown as MapGeoJSONFeature
  const { container } = render(depotCard(feature))
  const lines = [...container.querySelectorAll('tr')].map((row) =>
    [...row.children].map((c) => c.textContent)
  )
  return Object.fromEntries(lines)
}

describe('the depots', () => {
  it('have a sign and words for each use', () => {
    expect(USES.filter((use) => !existsSync(`src/icons/${iconOf(use)}.svg`))).toEqual([])
    expect(USES.filter((use) => labelOfUse(use) === use)).toEqual([])
  })

  it('say what one is used for, and the sentence that says so with its date', () => {
    const card = rows({
      name: 'PROLOGIS',
      use: 'home',
      tenants: 'Cultura',
      basis: 'document',
      why: 'l’unique locataire est CULTURA',
      said: '2025-03-04',
      volume: 240000
    })
    expect(card['Used for']).toBe('Household, hygiene and leisure goods')
    expect(card['Who is there']).toBe('Cultura')
    expect(card['What says so']).toBe(
      'Stated in an official document, 2025-03-04l’unique locataire est CULTURA'
    )
  })

  it('say a use is unknown, without a reason', () => {
    const card = rows({ name: 'SCI', use: 'unknown', rubriques: '1510,2925' })
    expect(card).toEqual({ 'Used for': 'Use unknown' })
  })

  it('are no other layer’s', () => {
    const feature = { layer: { id: 'extra_icpe' }, properties: {} } as unknown as MapGeoJSONFeature
    expect(depotCard(feature)).toBeUndefined()
  })
})

describe('what a depot may store', () => {
  it('each kind of goods once', () => {
    expect(mayStore('1510,2662,2663,4331')).toBe('plastics, rubber, tyres, flammable liquids')
  })

  it('nothing when its rubriques don’t say', () => {
    expect(mayStore('1510,2925')).toBeUndefined()
    expect(mayStore(undefined)).toBeUndefined()
  })
})

describe('a depot found in the search', () => {
  it('by who is there: what it is, whose, where', () => {
    const found = { type: 'feature', kind: 'depot', subtype: 'food', operator: 'ARGAN', town: 'Wissous' }
    expect(depots.searchDescription!(found)).toBe('Depot: Food (ARGAN), Wissous')
  })
})
