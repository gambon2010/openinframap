import { describe, expect, test } from 'vitest'
import type { UserFeature, UserLayer } from '../model/model.ts'
import { type PutBack, itemPutBack, layerPutBack } from './put-back.ts'

const item = (id: string, lon = 0, locked?: boolean): UserFeature => ({
  type: 'Feature',
  id,
  geometry: { type: 'Point', coordinates: [lon, 0] },
  properties: { kind: 'marker', locked }
})
const layer = (id: string, items: UserFeature[], more: Partial<UserLayer> = {}): UserLayer => ({
  id,
  name: id,
  style: {},
  features: new Map(items.map((each) => [each.id, each])),
  ...more
})
const layers = (...each: UserLayer[]) => new Map(each.map((one) => [one.id, one]))
/** "feature_delete L/a", or why not. */
const said = (put: PutBack) =>
  'blocked' in put
    ? put.blocked
    : put.edits.map((edit) => `${edit.op} ${edit.layer_id}${edit.feature_id ? `/${edit.feature_id}` : ''}`)

describe('an item', () => {
  test('changed, deleted or moved to another layer since', () => {
    const was = item('a')
    expect(said(itemPutBack(layers(layer('L', [item('a', 5)])), was, 'L'))).toEqual(['feature_update L/a'])
    expect(said(itemPutBack(layers(layer('L', [])), was, 'L'))).toEqual(['feature_create L/a'])
    const elsewhere = layers(layer('L', []), layer('M', [item('a', 5)]))
    expect(said(itemPutBack(elsewhere, was, 'L'))).toEqual(['feature_delete M/a', 'feature_create L/a'])
  })

  test("not when it can't be changed, or needn't", () => {
    const was = item('a')
    expect(said(itemPutBack(layers(), was, 'L'))).toBe('layer-gone')
    expect(said(itemPutBack(layers(layer('L', [was])), was, 'L'))).toBe('same')
    const closed = [
      layers(layer('L', [], { access: 'view' })),
      layers(layer('L', [], { style: { locked: true } })),
      layers(layer('L', []), layer('M', [item('a')], { access: 'view' })),
      layers(layer('L', [item('a', 5, true)]))
    ]
    for (const live of closed) expect(said(itemPutBack(live, was, 'L'))).toBe('closed')
  })
})

describe('a layer', () => {
  test('its name, look and items; those made since go, one moved into it since stays', () => {
    const past = layers(layer('L', [item('a'), item('b'), item('same')]), layer('M', [item('m')]))
    const now = layer('L', [item('a', 5), item('same'), item('new'), item('m')], { name: 'Other' })
    expect(said(layerPutBack(layers(now, layer('M', [])), past, 'L'))).toEqual([
      'layer_update L',
      'feature_update L/a',
      'feature_create L/b',
      'feature_delete L/new'
    ])
  })

  test('deleted since: made again, without what was added before it was', () => {
    const past = layers(layer('L', [item('a')], { style: { locked: true, symbolScale: 50000 } }))
    const put = layerPutBack(layers(), past, 'L', layer('L', [item('a', 9), item('late')]))
    expect(said(put)).toEqual(['layer_create L', 'feature_create L/a', 'feature_delete L/late'])
    expect('edits' in put && put.edits[0].data?.style).toEqual({ symbolScale: 50000 })
  })

  test('locked items are left alone; nothing when it is not yours, or as it was', () => {
    const past = layers(layer('L', [item('a')]))
    const locked = layers(layer('L', [item('a', 5, true), item('new', 0, true)]))
    expect(said(layerPutBack(locked, past, 'L'))).toBe('same')
    expect(said(layerPutBack(layers(layer('L', [], { access: 'view' })), past, 'L'))).toBe('closed')
    const notYours = layers(layer('L', [item('a')], { access: 'modify' }))
    expect(said(layerPutBack(layers(), notYours, 'L'))).toBe('closed')
  })
})
