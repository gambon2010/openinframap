import { act, render } from '@testing-library/react'
import type { Map } from 'maplibre-gl'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { KeySection } from '../../types.ts'
import { type KeyPart, buildKey, mapKey, swatchSpec, upstreamParts, withSections } from './key-data.tsx'

const element = (html: string): Element => {
  const holder = document.createElement('div')
  holder.innerHTML = html
  return holder.firstElementChild!
}

const names = (parts: KeyPart[]) => parts.map((part) => [part.title, part.lines.map((line) => line.name)])

describe("upstream's key, read", () => {
  const pane = element(`<div>
    <h3>Power</h3>
    <table>
      <tr><td>Line</td><td><svg data-colour="#ff0000"></svg></td></tr>
      <tr><td>CO<sub>2</sub> pipe</td><td><svg data-layer="petroleum_pipeline"></svg></td></tr>
    </table>
    <h3>No table</h3>
    <p>Words</p>
  </div>`)

  test('a part for each heading with a table, a line for each row', () => {
    expect(names(upstreamParts(pane))).toEqual([['Power', ['Line', 'CO2 pipe']]])
  })

  test('a label that is more than text keeps its look', () => {
    const [part] = upstreamParts(pane)
    const { container } = render(<p>{part.lines[1].label}</p>)
    expect(container.querySelector('p sub')?.textContent).toBe('2')
    expect(container.textContent).toBe('CO2 pipe')
  })

  test("a swatch is a copy: upstream's stays where it is", () => {
    const [part] = upstreamParts(pane)
    const { container } = render(<div>{part.lines[0].swatch}</div>)
    expect(container.querySelector('svg')?.dataset.colour).toBe('#ff0000')
    expect(pane.querySelectorAll('svg')).toHaveLength(2)
  })

  test('what a row hides, from its swatch', () => {
    expect(swatchSpec(element('<img data-icon="power_plant">'))).toEqual({ icon: 'power_plant' })
    expect(swatchSpec(element('<i data-layer="power_line"></i>'))).toEqual({ layers: ['power_line'] })
    expect(swatchSpec(element('<i data-colour="#123456"></i>'))).toEqual({ colour: '#123456' })
    const underground = { layers: ['power_line_underground', 'extra_power_line_underground'] }
    expect(swatchSpec(element('<i data-colour="#7A7A85" data-dash="2"></i>'))).toEqual(underground)
    expect(swatchSpec(element('<i data-colour="#000000" data-dash="2"></i>'))).toBeUndefined()
    expect(swatchSpec(null)).toBeUndefined()
  })
})

describe("the modules' sections", () => {
  const oil: KeyPart = {
    title: 'Petroleum',
    lines: ['Oil', 'Petroleum facility'].map((name) => ({ name, label: name, swatch: null }))
  }

  test("after upstream's, in their order", () => {
    const sites: KeySection = { title: 'Health', rows: [['Hospital', <i key="i" />]] }
    expect(names(withSections([oil], [sites]))).toEqual([
      ['Petroleum', ['Oil', 'Petroleum facility']],
      ['Health', ['Hospital']]
    ])
  })

  test('can add to one of upstream’s, replacing a row of it', () => {
    const facility: KeySection = {
      title: 'Petroleum',
      appendTo: 'Petroleum',
      replaces: ['Petroleum facility'],
      rows: [['Petroleum facility', <i key="i" />, { layers: ['petroleum_site'] }]]
    }
    const [part] = withSections([oil], [facility])
    expect(part.lines.map((line) => [line.name, line.hides])).toEqual([
      ['Oil', undefined],
      ['Petroleum facility', { layers: ['petroleum_site'] }]
    ])
    expect(oil.lines).toHaveLength(2)
  })
})

describe('the key once built', () => {
  const map = {
    isStyleLoaded: () => false,
    once: () => undefined,
    on: () => undefined,
    getStyle: () => ({ layers: [] })
  } as unknown as Map
  const airfield = { icon: 'site_military_airfield' }
  const depot = { icon: 'site_depot' }
  const sections: KeySection[] = [
    { title: 'Transport hubs', rows: [['Military airfield', null, airfield]] },
    {
      title: 'Military',
      rows: [
        ['Military airfield', null, airfield],
        ['Depot', null, depot, { hiddenAtFirst: true }]
      ]
    }
  ]

  beforeEach(() => {
    localStorage.clear()
    act(() => buildKey(map, element('<div></div>'), sections))
  })

  test('a kind listed in two sections is hidden in both at once, and the key says so', () => {
    const changed = vi.fn()
    const stop = mapKey.onChange(changed)
    const [transport, military] = mapKey.parts.map((part) => part.lines[0].hides!)
    mapKey.hider!.setHidden(transport, true)
    expect(mapKey.hider!.isHidden(military)).toBe(true)
    expect(changed).toHaveBeenCalled()
    stop()
  })

  test('some rows hidden at first', () => {
    expect(mapKey.hider!.isHidden(depot)).toBe(true)
    expect(mapKey.hider!.isHidden(airfield)).toBe(false)
  })
})
