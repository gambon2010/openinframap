import { describe, expect, test } from 'vitest'
import type { SavedChange, UserFeature, UserLayer } from '../model/model.ts'
import { changeWords, changedFields, pieceWords } from './history-words.ts'

const unit = (
  sidc: string,
  extra: Partial<UserFeature['properties']> = {},
  at = [7.75, 48.58]
): UserFeature => ({
  type: 'Feature',
  id: 'f',
  geometry: { type: 'Point', coordinates: at },
  properties: { kind: 'symbol', sidc, ...extra }
})

describe('changedFields', () => {
  test('identity, status and echelon, in words', () => {
    expect(changedFields(unit('SFGPUCI--------'), unit('SHGAUCI----F---'))).toEqual([
      'identity: Friend → Hostile',
      'status: Present → Planned',
      'echelon: None → Battalion / squadron'
    ])
  })

  test('descriptive fields by name', () => {
    const before = unit('SFGPUCI--------', { modifiers: { T: '2nd Bn' } })
    const after = unit('SFGPUCI--------', { modifiers: { T: '2nd Bn', M: '1st Bde', W: '301200ZOCT26' } })
    expect(changedFields(before, after)).toEqual(['higher formation', 'seen at'])
  })

  test('a removed field counts', () => {
    const before = unit('SFGPUCI--------', { modifiers: { M: '3rd Bde' } })
    expect(changedFields(before, unit('SFGPUCI--------'))).toEqual(['higher formation'])
  })

  test('moved, renamed, notes', () => {
    const before = unit('SFGPUCI--------', { name: 'a' })
    const after = unit('SFGPUCI--------', { name: 'b', notes: 'x' }, [7.76, 48.58])
    expect(changedFields(before, after)).toEqual(['name', 'notes', 'moved'])
  })

  test('a status, in words', () => {
    const status = (state: 'damaged' | 'destroyed', seen_at: string, unconfirmed?: boolean): UserFeature => ({
      ...unit(''),
      properties: {
        kind: 'status',
        status: { state, seen_at, unconfirmed, about: { layer: 'sites', id: 1 } }
      }
    })
    const before = status('damaged', '2026-12-23T10:00:00Z', true)
    expect(changedFields(before, status('destroyed', '2026-12-23T11:00:00Z'))).toEqual([
      'Damaged, not confirmed → Destroyed'
    ])
    expect(changedFields(before, status('damaged', '2026-12-23T11:00:00Z', true))).toEqual(['seen at'])
  })

  test('nothing changed, or no previous version', () => {
    expect(changedFields(unit('SFGPUCI--------'), unit('SFGPUCI--------'))).toEqual([])
    expect(changedFields(undefined, unit('SFGPUCI--------'))).toEqual([])
  })
})

describe('what happened, in words', () => {
  const layers = (...named: [id: string, name: string][]) =>
    new Map(
      named.map(([id, name]) => [id, { id, name, style: {}, features: new Map() } as UserLayer] as const)
    )
  const change = (op: SavedChange['op'], more: Partial<SavedChange> = {}) =>
    ({ op, layer_id: 'L', feature_id: null, after: null, ...more }) as SavedChange

  test('a deletion names what was there before it', () => {
    const before = layers(['L', 'Units'])
    before.get('L')!.features.set('f', unit('SFGPUCI--------', { name: '2nd Bn' }))
    expect(changeWords(change('layer_delete'), before)).toBe('Deleted the layer "Units"')
    expect(changeWords(change('feature_delete', { feature_id: 'f' }), before)).toContain('"2nd Bn"')
    const moved = unit('SFGPUCI--------', { name: '2nd Bn' }, [8, 49])
    expect(changeWords(change('feature_update', { feature_id: 'f', after: moved }), before)).toMatch(
      /^Changed .*"2nd Bn": moved$/
    )
  })

  test('a piece of work: how many changes, in which layers', () => {
    const [before, after] = [layers(['L', 'Units']), layers(['M', 'Bridges'], ['L', 'Units 2'])]
    const one = change('feature_create')
    expect(pieceWords([one], before, before)).toBe('1 change in Units')
    const brief = change('layer_create', { layer_id: 'N', after: { name: 'Brief' } })
    const several = [one, one, change('feature_create', { layer_id: 'M' }), brief]
    expect(pieceWords(several, before, after)).toBe('4 changes in Units 2, Bridges +1')
  })
})
