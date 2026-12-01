import { describe, expect, test } from 'vitest'
import { radioRows, radioTitle, radio_colours, radio_service_label } from './radio.ts'

describe("a radio site's card", () => {
  const site = {
    service: 'radio_network',
    services: 'radio_network,mobile',
    systems: 'LTE 800, PMR',
    operators: 'TDF',
    nature: 'Pylône autostable',
    height: 41,
    address: 'La Range',
    support: 74167,
    stations: '0162290002, 0162290003'
  }

  test('titled by its most telling service; its others, systems, numbers in rows', () => {
    expect(radioTitle(site)).toBe('Radio network, repeater (PMR, TETRA)')
    const rows = Object.fromEntries(radioRows(site))
    expect(rows['Used for']).toBe('Radio network, repeater (PMR, TETRA), Mobile network')
    expect(rows['Height']).toBe('41 m')
    expect(rows['ANFR numbers']).toBe('support 74167, stations 0162290002, 0162290003')
  })

  test('one service alone: not repeated in a row', () => {
    const rows = Object.fromEntries(radioRows({ ...site, services: 'radio_network' }))
    expect(rows['Used for']).toBeNull()
  })

  test('every service has a colour of its own and a label', () => {
    expect(new Set(Object.values(radio_colours)).size).toBe(Object.keys(radio_colours).length)
    for (const service of Object.keys(radio_colours)) expect(radio_service_label(service)).not.toBe(service)
  })
})
