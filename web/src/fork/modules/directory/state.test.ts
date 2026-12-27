import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Found } from './backend.ts'
import { Directory } from './state.ts'

const result = (count: number): Found => ({
  count,
  unplaced: 0,
  bounds: null,
  departements: []
})

/** Each request made, answered when the test says. */
let asked: { url: string; answer: (response: unknown) => void }[]

beforeEach(() => {
  asked = []
  vi.stubGlobal('fetch', (url: string, { signal }: RequestInit) => {
    return new Promise((answer, fail) => {
      asked.push({ url, answer })
      signal?.addEventListener('abort', () => fail(new Error('aborted')))
    })
  })
})
afterEach(() => vi.unstubAllGlobals())

const answered = (count: number) => ({ ok: true, json: async () => result(count) })

test('a filter changed while an answer is on its way: the older one is ignored', async () => {
  const directory = new Directory()
  directory.set('name', 'paul')
  directory.set('name', 'pierre')
  asked[0].answer(answered(1))
  asked[1].answer(answered(2))
  await vi.waitFor(() => expect(directory.searching).toBe(false))
  expect(directory.found).toEqual({ filters: { name: 'pierre' }, result: result(2) })
})

test('the last results stay until the next come; none once no filter is left', async () => {
  const directory = new Directory()
  directory.add('activity', '56', 'Restauration')
  asked[0].answer(answered(5))
  await vi.waitFor(() => expect(directory.found).not.toBeNull())
  directory.add('activity', '47', 'Commerce')
  expect(directory.searching).toBe(true)
  expect(directory.title).toBe('Restauration')
  directory.remove('activity', '56')
  directory.remove('activity', '47')
  expect(directory.found).toBeNull()
  expect(directory.searching).toBe(false)
})

test('the same value again asks nothing', () => {
  const directory = new Directory()
  directory.set('name', 'paul')
  directory.set('name', 'paul')
  expect(asked).toHaveLength(1)
})

test('a search refused says why', async () => {
  const directory = new Directory()
  directory.set('name', 'paul')
  asked[0].answer({ ok: false, status: 504 })
  await vi.waitFor(() => expect(directory.problem).toContain('takes too long'))
  expect(directory.found).toBeNull()
})

test('cleared, it still lists people; what was asked is a name by its filter', () => {
  const directory = new Directory()
  directory.replace({ filters: { people: 'home', role: '30' }, names: { 'role:30': 'Gérant' } })
  expect(directory.nameOf('role', '30')).toBe('Gérant')
  expect(directory.nameOf('activity', '30')).toBe('30')
  directory.clear()
  expect(directory.filters).toEqual({ people: 'home' })
  expect(directory.searching).toBe(false)
})
