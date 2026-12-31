import { describe, expect, it } from 'vitest'
import { placeOf } from './place-facts.ts'

const clicked = (source: string, sourceLayer: string, properties: object, id = 5) =>
  placeOf({ source, sourceLayer, properties, id } as never)

describe('a clicked place, as the backend knows it', () => {
  it('a site, a plant, a depot', () => {
    expect(clicked('sites', 'sites_point', { kind: 'landfill', osm_id: 12 })).toBe('landfill/12')
    expect(clicked('sites', 'sites_point', { kind: 'fuel', own_id: '77' })).toBe('own/77')
    expect(clicked('power', 'power_plant_point', { osm_id: -3 })).toBe('power_plant/-3')
    expect(clicked('petroleum', 'petroleum_facility', {}, 8)).toBe('petroleum_site/8')
    expect(clicked('depots', 'depot', { name: 'X' }, 99)).toBe('depot/99')
  })

  it('nothing else, nor a group of sites', () => {
    expect(clicked('power', 'power_line', { osm_id: 1 })).toBeNull()
    expect(clicked('sites', 'sites_point', { kind: 'landfill', count: 4 })).toBeNull()
  })
})
