import { afterEach, describe, expect, it, vi } from 'vitest'
import { wholeShape } from './whole-shape.ts'

const line = { type: 'LineString', coordinates: [] }
const answering = (ok: boolean, status = ok ? 200 : 404) =>
  vi.fn(async () => ({ ok, status, json: async () => ({ geometry: line, properties: { length_m: 420 } }) }))

describe('a whole street, asked for by its name', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is asked for once by the highlight and the details', async () => {
    const fetched = answering(true)
    vi.stubGlobal('fetch', fetched)
    const both = await Promise.all([wholeShape('name=once'), wholeShape('name=once')])
    expect(both[0]).toEqual({ geometry: line, length: 420 })
    expect(both[1]).toBe(both[0])
    expect(fetched).toHaveBeenCalledTimes(1)
  })

  it('is none when nothing has that name there, or nothing was asked', async () => {
    const fetched = answering(false)
    vi.stubGlobal('fetch', fetched)
    expect(await wholeShape('name=none')).toBeNull()
    expect(await wholeShape('')).toBeNull()
    expect(fetched).toHaveBeenCalledTimes(1)
  })

  it("is asked for again when the backend couldn't answer", async () => {
    vi.stubGlobal('fetch', answering(false, 502))
    expect(await wholeShape('name=later')).toBeNull()
    vi.stubGlobal('fetch', answering(true))
    expect((await wholeShape('name=later'))?.length).toBe(420)
  })
})
