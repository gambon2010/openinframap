// Copying what the map shows into My layers (the copy tool), on a fake map and renderer with
// a real store.
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { LayerSpecification, Map as MapLibre } from 'maplibre-gl'
import { OIM_TILES } from '../../../config.ts'
import { mapMode } from '../../../services/map-mode.ts'
import { UserFeature } from '../model/model.ts'
import { Store } from '../state/store.ts'
import { FakeMap, at, fakeRenderer } from './fake-map.ts'
import { canCopy } from './map-feature.ts'
import type { Renderer } from './render.ts'
import { Tools } from './tools.ts'

let map: FakeMap
let store: Store
let tools: Tools

/** The tools on a map with these layers. */
function useTools(layers: LayerSpecification[]) {
  tools = new Tools(
    map as unknown as MapLibre,
    store,
    fakeRenderer() as unknown as Renderer,
    () => layers as never
  )
}

async function click(lng: number, lat: number) {
  map.emit('click', at(lng, lat))
  // The copy (which may ask the backend) is finished.
  await new Promise((done) => setTimeout(done, 0))
}

function items(): UserFeature[] {
  return [...store.layers.values()].flatMap((l) => [...l.features.values()])
}

beforeEach(() => {
  localStorage.clear()
  if (mapMode.current) mapMode.leave(mapMode.current)
  map = new FakeMap()
  store = new Store()
  useTools([])
})

describe('copying', () => {
  test('the crosshair stays over what was just copied (it is selected)', async () => {
    tools.setTool({ mode: 'place', properties: { kind: 'marker' } })
    await click(0, 0)
    const [marker] = items()
    tools.setTool({ mode: 'copy' })
    tools.select(marker.id)
    map.found = () => [{ properties: { fid: marker.id } }]
    map.emit('mousemove', at(0, 0))
    expect(map.getCanvas().style.cursor).toBe('crosshair')
  })

  test('the map feature under the click goes into the layer, once', async () => {
    useTools([{ id: 'power_tower', zorder: 10 } as never])
    map.found = () => [
      {
        layer: { id: 'power_tower' },
        source: 'power',
        sourceLayer: 'power_tower',
        properties: { osm_id: 5, name: 'T5' },
        geometry: { type: 'Point', coordinates: [3, 4] }
      } as never
    ]
    tools.setTool({ mode: 'copy' })
    await click(3, 4)
    const [copy] = items()
    expect(copy.properties.kind).toBe('copy')
    expect(copy.properties.copy).toEqual({
      source: 'power',
      sourceLayer: 'power_tower',
      layer: 'power_tower'
    })
    await click(3, 4)
    expect(items()).toHaveLength(1)
    expect(tools.message).toMatch(/Already/)
  })

  test('a double-click copies it once', async () => {
    useTools([{ id: 'power_tower', zorder: 10 } as never])
    map.found = () => [
      {
        layer: { id: 'power_tower' },
        source: 'power',
        sourceLayer: 'power_tower',
        properties: { osm_id: 5 },
        geometry: { type: 'Point', coordinates: [3, 4] }
      } as never
    ]
    tools.setTool({ mode: 'copy' })
    map.emit('click', at(3, 4))
    await click(3, 4)
    expect(items()).toHaveLength(1)
  })

  test('Shift + drag copies everything in the box, each once', async () => {
    useTools([{ id: 'power_tower', zorder: 10 } as never])
    const tower = (id: number) =>
      ({
        layer: { id: 'power_tower' },
        source: 'power',
        sourceLayer: 'power_tower',
        properties: { osm_id: id },
        geometry: { type: 'Point', coordinates: [id, id] }
      }) as never
    // The same tower twice (as a tile edge can give it), and another.
    map.found = () => [tower(1), tower(1), tower(2)]
    tools.setTool({ mode: 'copy' })
    map.emit('mousedown', at(0, 0, true))
    map.emit('mousemove', at(3, 3))
    map.emit('mouseup', at(3, 3))
    await new Promise((done) => setTimeout(done, 0))
    expect(items()).toHaveLength(2)
    expect(tools.message).toMatch(/Copied 2/)
    expect(map.dragPan.enable).toHaveBeenCalled()
  })

  test('an interior (an underground place, a room) is not, though from our tile server', () => {
    const withIndoor = {
      getStyle: () => ({
        sources: { indoor: { type: 'vector', tiles: [`${OIM_TILES}/indoor/{z}/{x}/{y}.pbf`] } }
      })
    } as unknown as MapLibre
    const place = { layer: { id: 'buildings_indoor_place' }, source: 'indoor' } as never
    expect(canCopy(withIndoor, place)).toBe(false)
  })

  test("a pylon's number, a shop's sign aren't things of their own", () => {
    const number = { layer: { id: 'power_tower_number' }, source: 'power', sourceLayer: 'tower_number' }
    expect(canCopy(map as unknown as MapLibre, number as never)).toBe(false)
    const pylon = { layer: { id: 'power_tower' }, source: 'power', sourceLayer: 'power_tower' }
    expect(canCopy(map as unknown as MapLibre, pylon as never)).toBe(true)
    const shop = { layer: { id: 'shops' }, source: 'power', sourceLayer: 'shop' }
    expect(canCopy(map as unknown as MapLibre, shop as never)).toBe(false)
  })

  test("the background map's roads aren't copied, the infrastructure is", async () => {
    useTools([{ id: 'power_tower', zorder: 10 } as never, { id: 'roads_ground_minor', zorder: 5 } as never])
    const road = {
      layer: { id: 'roads_ground_minor' },
      source: 'basemap',
      sourceLayer: 'roads',
      properties: { name: 'Rue du Ried' },
      geometry: {
        type: 'LineString',
        coordinates: [
          [0, 0],
          [1, 1]
        ]
      }
    } as never
    const tower = {
      layer: { id: 'power_tower' },
      source: 'power',
      sourceLayer: 'power_tower',
      properties: { osm_id: 1 },
      geometry: { type: 'Point', coordinates: [1, 1] }
    } as never
    map.found = () => [road, tower]
    tools.setTool({ mode: 'copy' })
    map.emit('mousedown', at(0, 0, true))
    map.emit('mouseup', at(3, 3))
    await new Promise((done) => setTimeout(done, 0))
    expect(items().map((i) => i.properties.copy?.sourceLayer)).toEqual(['power_tower'])
  })

  test('a building becomes a building item named by its number, its exact outline from the backend, once', async () => {
    useTools([{ id: 'buildings_outline', zorder: -10 } as never])
    const square = (w: number, e: number) => ({
      type: 'Polygon',
      coordinates: [
        [
          [w, 0],
          [e, 0],
          [e, 1],
          [w, 1],
          [w, 0]
        ]
      ]
    })
    const building = 35184388166030
    map.found = () => [
      {
        id: building,
        layer: { id: 'buildings_outline' },
        source: 'basemap',
        sourceLayer: 'buildings',
        properties: { kind: 'building', height: 12 },
        geometry: square(0, 1.1)
      } as never
    ]
    // Cut at a tile edge (x = 1), each piece a little over it.
    map.pieces = [
      { id: building, geometry: square(0, 1.1) },
      { id: building, geometry: square(0.9, 2) }
    ] as never
    // The backend joins its pieces from the zoom 15 tiles (here, a bit wider than
    // what's on screen: zoomed out, the tiles' shapes are simplified).
    const asked: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url)
      // Its number and name, and its outline.
      const answer = url.startsWith('/background/building-names')
        ? { number: 'WIS-47', name: 'Mairie' }
        : { geometry: square(0, 2.5) }
      return new Response(JSON.stringify(answer))
    })
    tools.setTool({ mode: 'copy' })
    await click(0.5, 0.5)
    const [copy] = items()
    expect(asked).toContain(`/background/building/${building}?lon=0&lat=0`)
    expect(copy.properties).toMatchObject({ kind: 'building', height: 12, name: 'Mairie · WIS-47' })
    expect(copy.properties.color).toBeTruthy()
    const xs = (copy.geometry as GeoJSON.Polygon).coordinates[0].map(([x]) => x)
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([0, 2.5])
    await click(0.5, 0.5)
    expect(items()).toHaveLength(1)
    expect(tools.message).toMatch(/Already/)
    // The backend out of reach: the pieces on screen, joined.
    vi.stubGlobal('fetch', async () => {
      throw new Error('offline')
    })
    store.deleteFeatures([copy.id])
    await click(0.5, 0.5)
    const xs2 = (items()[0].geometry as GeoJSON.Polygon).coordinates[0].map(([x]) => x)
    expect([Math.min(...xs2), Math.max(...xs2)]).toEqual([0, 2])
    // And no name or number to call it by.
    expect(items()[0].properties.name).toBeUndefined()
    vi.unstubAllGlobals()
  })

  test('a building with a floor plan keeps it (its floors shown from its card)', async () => {
    useTools([{ id: 'buildings_outline', zorder: -10 } as never])
    const square = {
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 0]
        ]
      ]
    }
    const building = 35185524979506
    map.found = () => [
      {
        id: building,
        layer: { id: 'buildings_outline' },
        source: 'basemap',
        sourceLayer: 'buildings',
        properties: {},
        geometry: square
      } as never
    ]
    map.pieces = [{ id: building, geometry: square }] as never
    const plan = { levels: [-1, 0], pieces: { type: 'FeatureCollection', features: [] } }
    vi.stubGlobal('fetch', async (url: string) => {
      const answer = url.endsWith(`/indoor/building/${building}/plan`)
        ? plan
        : url.startsWith('/background/building-names')
          ? { number: null, name: 'Gare' }
          : { geometry: square }
      return new Response(JSON.stringify(answer))
    })
    tools.setTool({ mode: 'copy' })
    await click(0.5, 0.5)
    expect(items()[0].properties.floors).toEqual(plan)
    vi.unstubAllGlobals()
  })
})
