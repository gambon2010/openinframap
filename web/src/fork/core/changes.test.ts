import { expect, test, vi } from 'vitest'
import { Changes } from './changes.ts'

test('each change raises the version, then tells the listeners', () => {
  const changes = new Changes()
  const seen: number[] = []
  changes.onChange(() => seen.push(changes.version))
  changes.notify()
  changes.notify()
  expect(seen).toEqual([1, 2])
})

test('a listener stopped is not told any more', () => {
  const changes = new Changes()
  const listener = vi.fn()
  const stop = changes.onChange(listener)
  stop()
  changes.notify()
  expect(listener).not.toHaveBeenCalled()
})

test('one stopping while they are told: the others still are', () => {
  const changes = new Changes()
  const last = vi.fn()
  const stop = changes.onChange(() => stop())
  changes.onChange(last)
  changes.notify()
  expect(last).toHaveBeenCalledOnce()
})
