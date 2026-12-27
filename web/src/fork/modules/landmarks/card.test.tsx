import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { landmarkCard } from './card.tsx'
import { PEAKS_LAYER, REPEATERS_LAYER, TOWERS_LAYER } from './landmarks.constants.ts'

/** The words of a landmark's card. */
function words(layer: string, properties: Record<string, unknown>): string[] {
  const feature = { layer: { id: layer }, properties } as unknown as MapGeoJSONFeature
  const { container } = render(landmarkCard(feature))
  return [...container.querySelectorAll('h3, th, td')].map((cell) => cell.textContent ?? '')
}

describe('a landmark’s card', () => {
  it('a peak: its name and altitude', () => {
    expect(words(PEAKS_LAYER, { kind: 'peak', name: 'Grand Ballon', metres: 1424 })).toEqual([
      'Grand Ballon',
      expect.any(String),
      'Peak',
      'Altitude',
      '1424 m'
    ])
  })

  it('a peak mapped without an altitude: the terrain’s, said to be about', () => {
    const found = words(PEAKS_LAYER, { kind: 'peak', name: 'Hohneck', metres: 1360, from_terrain: true })
    expect(found).toContain('about 1360 m')
  })

  it('a tower without a name: what it is, and its height', () => {
    expect(words(TOWERS_LAYER, { kind: 'mast', metres: 120.4 })).toEqual(['Mast', 'Height', '120 m'])
  })

  it('a place with two repeaters: each with its frequencies', () => {
    const repeaters = [
      { callsign: 'F5ZAL', active: true, band: '2 m', out: 145.6, in: 145, tone: 67, mode: 'FM' },
      { callsign: 'F5ZAA', active: false, beacon: true, mode: 'Balise', out: 432.4, in: 432.4 }
    ]
    const found = words(REPEATERS_LAYER, {
      callsigns: 'F5ZAL, F5ZAA',
      town: 'Le Hohwald',
      locator: 'JN38OI12AB',
      repeaters: JSON.stringify(repeaters)
    })
    expect(found[0]).toBe('F5ZAL, F5ZAA')
    expect(found.slice(-4)).toEqual([
      '1. F5ZAL',
      'FM, 2 mout 145.6 MHz, in 145 MHz, tone 67 Hz',
      '2. F5ZAA',
      'Beacon, off the air432.4 MHz'
    ])
  })

  it('is no other layer’s', () => {
    const feature = { layer: { id: 'power_tower' }, properties: {} } as unknown as MapGeoJSONFeature
    expect(landmarkCard(feature)).toBeUndefined()
  })
})
