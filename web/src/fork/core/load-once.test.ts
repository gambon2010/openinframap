import { expect, test, vi } from 'vitest'
import { loadOnce } from './load-once.ts'

test('loaded once, for everyone who asks', async () => {
  const load = vi.fn(async () => 'library')
  const library = loadOnce(load)
  expect(await Promise.all([library(), library()])).toEqual(['library', 'library'])
  expect(load).toHaveBeenCalledTimes(1)
})

test('a failure isn’t kept', async () => {
  const load = vi.fn(async () => 'library').mockRejectedValueOnce(new Error('offline'))
  const library = loadOnce(load)
  await expect(library()).rejects.toThrow('offline')
  expect(await library()).toBe('library')
})
