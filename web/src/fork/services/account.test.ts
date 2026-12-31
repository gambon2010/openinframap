import { afterEach, expect, test, vi } from 'vitest'
import { accountName, whoAmI } from './account.ts'

afterEach(() => vi.unstubAllGlobals())

test('no answer: the last account known, and the server asked again the next time', async () => {
  localStorage.setItem('oim-account', 'ann')
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')))
  expect(await whoAmI()).toBeNull()
  expect(await accountName()).toBe('ann')
  const answered = vi.fn(async () => Response.json({ name: 'bob', is_admin: false }))
  vi.stubGlobal('fetch', answered)
  expect(await accountName()).toBe('bob')
  await whoAmI()
  expect(answered).toHaveBeenCalledOnce()
})
