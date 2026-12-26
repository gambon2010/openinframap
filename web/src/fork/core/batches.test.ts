import { expect, test } from 'vitest'
import { inBatches } from './batches.ts'

test('each done, in order, a few at a time', async () => {
  let running = 0
  let most = 0
  const doubled = await inBatches([...Array(30).keys()], async (n) => {
    most = Math.max(most, ++running)
    await new Promise((done) => setTimeout(done, 0))
    running--
    return n * 2
  })
  expect(doubled).toEqual([...Array(30).keys()].map((n) => n * 2))
  expect(most).toBe(8)
})
