import { describe, expect, it, vi } from 'vitest'
import type { Map } from 'maplibre-gl'
import { onlyTilesWithData, reaches, worldBox } from './tiles-with-data.ts'

const line = (...coordinates: [number, number][]): GeoJSON.Feature => ({
  type: 'Feature',
  properties: {},
  geometry: { type: 'LineString', coordinates }
})
const collection = (...features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features
})
const STRASBOURG = line([7.7, 48.5], [7.8, 48.6])

describe('where shapes are', () => {
  it('nowhere without any', () => {
    expect(worldBox(collection())).toBeNull()
  })

  it('in their tiles, not in others', () => {
    const box = worldBox(collection(STRASBOURG))!
    expect(reaches(box, { z: 0, x: 0, y: 0 })).toBe(true)
    expect(reaches(box, { z: 8, x: 133, y: 88 })).toBe(true)
    expect(reaches(box, { z: 8, x: 129, y: 88 })).toBe(false)
    expect(reaches(box, { z: 8, x: 133, y: 91 })).toBe(false)
  })

  it('in the next tile too when close to its edge', () => {
    const atGreenwich = worldBox(line([0.001, 48], [0.002, 48]))!
    expect(reaches(atGreenwich, { z: 5, x: 16, y: 11 })).toBe(true)
    expect(reaches(atGreenwich, { z: 5, x: 15, y: 11 })).toBe(true)
    expect(reaches(atGreenwich, { z: 5, x: 14, y: 11 })).toBe(false)
  })

  it('on both sides of the map across the 180th meridian', () => {
    const fiji = worldBox(line([178, -17], [182, -17]))!
    expect(reaches(fiji, { z: 3, x: 0, y: 4 })).toBe(true)
    expect(reaches(fiji, { z: 3, x: 7, y: 4 })).toBe(true)
  })
})

describe("a map's sources", () => {
  const tile = (z: number, x: number, y: number) => ({ canonical: { z, x, y } })

  function mapWith(source: Record<string, unknown>) {
    const listeners: ((e: { sourceId: string }) => void)[] = []
    const map = { on: (_: string, l: (typeof listeners)[0]) => listeners.push(l), getSource: () => source }
    onlyTilesWithData(map as unknown as Map)
    for (const listener of listeners) listener({ sourceId: 'any' })
    return source as { hasTile?: (t: ReturnType<typeof tile>) => boolean }
  }

  it('follow their data', () => {
    let data: unknown = collection()
    const source = mapWith({ type: 'geojson', serialize: () => ({ data }) })
    expect(source.hasTile!(tile(8, 133, 88))).toBe(false)
    data = collection(STRASBOURG)
    expect(source.hasTile!(tile(8, 133, 88))).toBe(true)
    expect(source.hasTile!(tile(8, 10, 10))).toBe(false)
  })

  it('keep every tile when the data is an address', () => {
    const source = mapWith({ type: 'geojson', serialize: () => ({ data: 'https://localhost/a.json' }) })
    expect(source.hasTile!(tile(8, 10, 10))).toBe(true)
  })

  it('of tiles are left alone', () => {
    const hasTile = vi.fn()
    expect(mapWith({ type: 'vector', hasTile }).hasTile).toBe(hasTile)
    expect(mapWith({ type: 'raster' }).hasTile).toBeUndefined()
  })
})
