import { describe, expect, test } from 'vitest'
import { UserFeature } from '../model/model.ts'
import { changedFields } from './playback.ts'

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
