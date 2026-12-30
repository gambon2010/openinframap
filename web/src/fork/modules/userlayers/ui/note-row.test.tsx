// A map feature's note written in its details (note-row.tsx), on a real store.
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import type { Thing } from '../map/tools/pick-things.ts'
import { Store } from '../state/store.ts'
import { OtherNotes, writeNote } from './note-row.tsx'
import type { StatusContext } from './status-set.ts'

const DEPOT: Thing = {
  about: { layer: 'sites', id: 1 },
  feature: {
    layer: { id: 'sites_military' },
    sourceLayer: 'sites_area',
    properties: { osm_id: 1 },
    geometry: { type: 'Point', coordinates: [1, 0] }
  } as unknown as MapGeoJSONFeature
}

let store: Store
let context: StatusContext

beforeEach(() => {
  localStorage.clear()
  // Out of reach: the shape on screen.
  vi.stubGlobal('fetch', async () => ({ ok: false }))
  store = new Store()
  store.createLayer('Ours')
  context = {
    ws: { store, map: {}, tools: { activeLayer: () => store.activeLayer! } },
    titleOf: () => 'Depot'
  } as unknown as StatusContext
})
afterEach(() => vi.unstubAllGlobals())

const notes = () =>
  [...store.layers.get(store.activeLayer!)!.features.values()].map(({ properties }) => properties)

test('its first words make it, others change it, none take it off', async () => {
  await writeNote(context, DEPOT, 'Gate on the north side')
  expect(notes()).toEqual([
    { kind: 'note', name: 'Depot', about: DEPOT.about, notes: 'Gate on the north side' }
  ])
  await writeNote(context, DEPOT, 'Gate closed')
  expect(notes().map((note) => note.notes)).toEqual(['Gate closed'])
  await writeNote(context, DEPOT, '')
  expect(notes()).toEqual([])
})

test('the other layers’ notes of it are shown, with their layer', async () => {
  await writeNote(context, DEPOT, 'Theirs')
  const theirs = store.activeLayer
  store.createLayer('Mine')
  const mine = [...store.layers.values()].find((layer) => layer.id !== theirs)
  render(<OtherNotes store={store} target={mine} about={DEPOT.about} />)
  expect(screen.getByText('Ours').parentElement?.textContent).toBe('Ours: Theirs')
})
