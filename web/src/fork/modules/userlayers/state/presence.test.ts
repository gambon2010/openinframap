import { beforeEach, expect, test, vi } from 'vitest'
import type { UserLayer } from '../model/model.ts'
import { Presence } from './presence.ts'

let said: unknown[]

beforeEach(() => {
  vi.useFakeTimers()
  said = []
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    said.push(JSON.parse(String(init.body)).selected)
    return { ok: true }
  })
  return () => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

const layerOf = (item: string) => (item === 'gone' ? undefined : ({ id: 'L' } as UserLayer))

test('said when it changes, again now and then, and when My layers close', () => {
  const presence = new Presence()
  presence.tell(null, layerOf)
  expect(said).toEqual([]) // never opened: nothing to say
  presence.tell(['F', 'gone'], layerOf)
  presence.tell(['F'], layerOf)
  expect(said).toEqual([[{ layer: 'L', item: 'F' }]])
  vi.advanceTimersByTime(20_000)
  expect(said).toHaveLength(2)
  presence.tell(null, layerOf)
  expect(said.at(-1)).toBeNull()
  vi.advanceTimersByTime(60_000)
  expect(said).toHaveLength(3)
})
