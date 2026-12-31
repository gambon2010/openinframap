import { expression } from '@maplibre/maplibre-gl-style-spec'
import { describe, expect, it } from 'vitest'
import { Layer } from '@russss/maplibregl-layer-switcher'
import { entryIsShown, shownPrefixes } from './shown-entries.ts'

/** What the filter says of an entry, with these on. */
function shown(prefix: string, on: string[] | undefined): unknown {
  const made = expression.createExpression(entryIsShown(prefix), 'layers[0].filter', null, {
    'oim-shown-entries': on
  })
  if (made.result === 'error') throw new Error(JSON.stringify(made.value))
  return made.value.evaluate({ zoom: 10 })
}

describe('which entries are on', () => {
  it('reads the switcher, whatever the address left in it', () => {
    const switcher = {
      _visible: ['P', 'gone'],
      _layerIndex: { P: new Layer('P', 'Power', 'power_'), W: new Layer('W', 'Water', 'water_') }
    }
    expect(shownPrefixes(switcher)).toEqual(['power_'])
  })

  it('tells a filter, and nothing is on before it is told', () => {
    expect(shown('power_', ['power_', 'water_'])).toBe(true)
    expect(shown('power_', ['water_'])).toBe(false)
    expect(shown('power_', undefined)).toBe(false)
  })
})
