// Statuses on map features (status.ts).
import { describe, expect, test } from 'vitest'
import {
  affectedLines,
  numberedSubject,
  pylonStatuses,
  seenWords,
  shownStatuses,
  statusIn,
  statusWords,
  subjectAt,
  subjectKey
} from './status.ts'
import type { FeatureStatus, StatusState } from './status.types.ts'
import type { UserFeature, UserLayer } from './model.ts'

const tile = (sourceLayer: string, properties: Record<string, unknown>, layerId = sourceLayer, id?: number) =>
  ({ sourceLayer, properties, id, layer: { id: layerId } }) as unknown as Parameters<
    typeof numberedSubject
  >[0]

describe('which feature a status is about', () => {
  test('an OpenStreetMap feature: its number, the same as an area and as an icon', () => {
    const area = numberedSubject(tile('power_substation', { osm_id: -12 }))!
    const icon = numberedSubject(tile('power_substation_point', { osm_id: -12 }))!
    expect(subjectKey(area)).toBe(subjectKey(icon))
    expect(subjectKey(area)).not.toBe(subjectKey(numberedSubject(tile('power_plant', { osm_id: -12 }))!))
  })

  test("a building: the background map's number, zoomed in or out", () => {
    const near = numberedSubject(tile('buildings', {}, 'buildings_outline', 7))
    const far = numberedSubject(tile('buildings_large', {}, 'buildings_zoomed_out', 7))
    expect(near).toEqual({ layer: 'buildings', id: 7 })
    expect(far).toEqual(near)
  })

  test('open data: its official number, never the one each import gives again', () => {
    expect(numberedSubject(tile('extra_facility', { id: 5, aiot: '0006700123' }))).toEqual({
      layer: 'extra_facility',
      id: 6700123
    })
    expect(numberedSubject(tile('extra_radio_site', { id: 5, support: 42 }))?.id).toBe(42)
    expect(numberedSubject(tile('extra_power_substation', { id: 5 }))).toBeNull()
    expect(numberedSubject(tile('extra_facility', { id: 5 }))).toBeNull()
  })

  test('a site made by joining others: its first part’s number (its own changes at each build)', () => {
    const area = numberedSubject(tile('sites_area', { first_part: '-42' }, 'sites_military_area', 229_832))
    const icon = numberedSubject(tile('sites_point', { first_part: '-42' }, 'sites_military_icon', 230_001))
    expect(area).toEqual({ layer: 'merged_site', id: -42 })
    expect(icon).toEqual(area)
  })

  test('without one: its place, to about a metre', () => {
    const key = subjectKey(subjectAt('extra_power_substation', [7.4722213, 48.6466001]))
    expect(subjectKey(subjectAt('extra_power_substation', [7.4722214, 48.6466004]))).toBe(key)
    expect(subjectKey(subjectAt('extra_power_substation', [7.47224, 48.6466]))).not.toBe(key)
  })
})

const item = (id: string, state: StatusState, about = 1, seen_at = '2026-12-23T10:00:00Z'): UserFeature => ({
  type: 'Feature',
  id,
  geometry: { type: 'Point', coordinates: [0, 0] },
  properties: { kind: 'status', status: { state, seen_at, about: { layer: 'sites', id: about } } }
})
const layer = (id: string, ...items: UserFeature[]): UserLayer => ({
  id,
  name: id,
  style: {},
  features: new Map(items.map((i) => [i.id, i]))
})

describe('what the layers say', () => {
  test("a layer's status of a feature: the one seen last when there are two", () => {
    const old = item('a', 'working', 1, '2026-12-23T08:00:00Z')
    const recent = item('b', 'damaged', 1, '2026-12-23T09:00:00Z')
    expect(statusIn(layer('l', recent, old), 'sites:1')?.id).toBe('b')
    expect(statusIn(layer('l', old), 'sites:2')).toBeUndefined()
  })

  test('the top layer is drawn, marked when another one says something else', () => {
    const top = layer('top', item('a', 'destroyed', 1), item('b', 'working', 2))
    const under = layer('under', item('c', 'damaged', 1), item('d', 'working', 2), item('e', 'working', 3))
    const shown = shownStatuses([top, under]).map((s) => [s.item.id, s.disputed])
    expect(shown).toEqual([
      ['a', true],
      ['b', false],
      ['e', false]
    ])
  })

  test('two in one layer are not a disagreement', () => {
    const both = layer('l', item('a', 'working', 1), item('b', 'damaged', 1, '2026-12-23T11:00:00Z'))
    expect(shownStatuses([both]).map((s) => [s.item.id, s.disputed])).toEqual([['b', false]])
  })
})

describe('pylons and their lines', () => {
  const line = (...ways: number[]) => ({
    ways,
    geometry: { type: 'MultiLineString' as const, coordinates: [] }
  })
  const pylon = (id: string, about: number, state: StatusState, ...ways: number[][]) => {
    const made = item(id, state, about)
    made.properties.status!.lines = ways.map((w) => line(...w))
    return made
  }
  const ours = layer(
    'ours',
    pylon('a', 1, 'threatened', [7, 8]),
    pylon('b', 2, 'destroyed', [7, 8], [9]),
    pylon('c', 3, 'working', [10])
  )

  test("a line shows the worst of its pylons', once; a working pylon leaves it alone", () => {
    const affected = affectedLines(shownStatuses([ours])).map((l) => [l.line.ways, l.status.state])
    expect(affected).toEqual([
      [[7, 8], 'destroyed'],
      [[9], 'destroyed']
    ])
  })

  test("what's wrong along a line, from any of its ways, the worst first", () => {
    expect(pylonStatuses(ours, 8).map((i) => i.id)).toEqual(['b', 'a'])
    expect(pylonStatuses(ours, 10)).toEqual([])
  })
})

test('in words', () => {
  const status = { state: 'destroyed', unconfirmed: true, seen_at: '2026-12-23T10:00:00Z' } as FeatureStatus
  expect(statusWords(status)).toBe('Destroyed, not confirmed')
  expect(statusWords({ state: 'working' })).toBe('Working')
  expect(seenWords(status, new Date('2026-12-23T12:00:00Z'))).toBe('seen 2 h ago')
})
