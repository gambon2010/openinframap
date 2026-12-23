// Statuses as the map draws them (status-layers.ts).
import { expect, test } from 'vitest'
import { STATUS_PREFIX, lineFeature, statusFeatures, statusLayers } from './status-layers.ts'
import type { ShownStatus } from '../model/status.ts'
import type { CarriedLine } from '../model/status.types.ts'

const POINT: GeoJSON.Point = { type: 'Point', coordinates: [0, 0] }
const CARRIED: CarriedLine = {
  ways: [7, 8],
  geometry: {
    type: 'MultiLineString',
    coordinates: [
      [
        [0, 0],
        [1, 1]
      ]
    ]
  }
}

function shown(geometry: GeoJSON.Geometry, more: Partial<ShownStatus['status']> = {}, disputed = false) {
  const status: ShownStatus['status'] = {
    state: 'damaged',
    seen_at: '2026-12-23T10:00:00Z',
    about: { layer: 'sites', id: 1 },
    ...more
  }
  const item = {
    type: 'Feature' as const,
    id: 'a',
    geometry,
    properties: { kind: 'status' as const, status }
  }
  return statusFeatures({ item, status, disputed })
}

test('the shape, and a mark at its middle', () => {
  const square = [
    [0, 0],
    [2, 0],
    [2, 2],
    [0, 2],
    [0, 0]
  ]
  const [shape, mark] = shown({ type: 'Polygon', coordinates: [square] })
  expect(shape.properties).toMatchObject({ role: 'shape', unconfirmed: false })
  expect(mark.geometry).toEqual({ type: 'Point', coordinates: [1, 1] })
  expect(mark.properties).toMatchObject({ role: 'mark', fid: 'a', image: 'status-mark:damaged' })
})

test('a pylon with something wrong has a pin; a working one a badge, as anything else', () => {
  expect(shown(POINT, { lines: [CARRIED] })[1].properties).toMatchObject({
    role: 'pin',
    image: 'status-pin:damaged'
  })
  expect(shown(POINT, { lines: [CARRIED], state: 'working' })[1].properties?.role).toBe('mark')
})

test("a line is drawn in its pylon's state, without a mark of its own", () => {
  const status: ShownStatus['status'] = {
    state: 'destroyed',
    unconfirmed: true,
    seen_at: '',
    about: { layer: 'power_tower', id: 1 }
  }
  const drawn = lineFeature({ line: CARRIED, status })
  expect(drawn.geometry).toBe(CARRIED.geometry)
  expect(drawn.properties).toMatchObject({ role: 'line', unconfirmed: true })
  expect(drawn.properties).not.toHaveProperty('fid')
})

test('the badge says when not confirmed, and when another layer disagrees', () => {
  expect(shown(POINT, { unconfirmed: true }, true)[1].properties?.image).toBe('status-mark:damaged?≠')
})

test('the layer switcher finds every status layer by its prefix', () => {
  expect(statusLayers().every((layer) => layer.id.startsWith(STATUS_PREFIX))).toBe(true)
})
