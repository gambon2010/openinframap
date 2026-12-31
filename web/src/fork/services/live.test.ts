import { afterEach, beforeEach, expect, test, vi } from 'vitest'

/** The browser's, as far as live.ts goes. */
class FakeSource extends EventTarget {
  static readonly CLOSED = 2
  static opened: FakeSource[] = []
  readyState = 1

  constructor() {
    super()
    FakeSource.opened.push(this)
  }

  say(kind: string, data: unknown) {
    this.dispatchEvent(new MessageEvent(kind, { data: JSON.stringify(data) }))
  }

  /** Answered something other than 200: the browser gives up. */
  refuse() {
    this.readyState = FakeSource.CLOSED
    this.dispatchEvent(new Event('error'))
  }
}

beforeEach(() => {
  FakeSource.opened = []
  vi.resetModules()
  vi.useFakeTimers()
  vi.stubGlobal('EventSource', FakeSource)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('one connection for all, opened again when the browser gave up', async () => {
  const { onLive } = await import('./live.ts')
  const changes = vi.fn()
  onLive('changes', changes)
  onLive('ready', () => undefined)
  expect(FakeSource.opened).toHaveLength(1)
  FakeSource.opened[0].refuse()
  expect(FakeSource.opened).toHaveLength(1)
  vi.advanceTimersByTime(1000)
  expect(FakeSource.opened).toHaveLength(2)
  // Refused again: a longer wait.
  FakeSource.opened[1].refuse()
  vi.advanceTimersByTime(1000)
  expect(FakeSource.opened).toHaveLength(2)
  vi.advanceTimersByTime(1000)
  FakeSource.opened[2].say('changes', { last: 7 })
  expect(changes).toHaveBeenCalledWith({ last: 7 })
})

test('a short cut is left to the browser', async () => {
  const { onLive } = await import('./live.ts')
  onLive('ready', () => undefined)
  FakeSource.opened[0].dispatchEvent(new Event('error'))
  vi.advanceTimersByTime(60_000)
  expect(FakeSource.opened).toHaveLength(1)
})
