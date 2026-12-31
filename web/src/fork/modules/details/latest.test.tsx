import { afterEach, expect, test, vi } from 'vitest'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import type { ForkContext } from '../../types.ts'

vi.mock('../../ui/highlight.ts', () => ({ addWholeShape: () => undefined }))
vi.mock('./near-click.ts', () => ({ nothingClickableAt: () => true, selectNearLines: () => undefined }))
vi.mock('./circuit.ts', () => ({ circuitBelowDetails: () => undefined }))
vi.mock('./deselect.ts', () => ({ deselectOnEmptyClicks: () => undefined }))
vi.mock('../../ui/left-column.tsx', async () => {
  const { Details } = await import('../../ui/details-panel.tsx')
  const highlight = { clear: () => undefined, showFeature: () => undefined }
  return { leftColumn: { details: new Details(), highlight } }
})

const feature = (id: number) =>
  ({
    source: 'power',
    layer: { id: 'power_line' },
    properties: { osm_id: id }
  }) as unknown as MapGeoJSONFeature

afterEach(() => vi.unstubAllGlobals())

test('of two clicks, the last card stays, even when the first takes longer to come', async () => {
  const { default: module, webAddress } = await import('./index.tsx')
  const { leftColumn } = await import('../../ui/left-column.tsx')
  const waiting = new Map<number, (element: Element) => void>()
  const popupHtml = (clicked: MapGeoJSONFeature) =>
    new Promise<Element>((come) => waiting.set(clicked.properties.osm_id, come))
  module.init!({ map: {}, infoPopup: { popupHtml, layers: [] } } as unknown as ForkContext)
  module.popup!.open!(feature(1))
  module.popup!.open!(feature(2))
  waiting.get(2)!(document.createElement('div'))
  await vi.waitFor(() => expect(leftColumn.details.shows).toBe(1))
  waiting.get(1)!(document.createElement('div'))
  await new Promise((later) => setTimeout(later, 0))
  expect(leftColumn.details.shows).toBe(1)
  expect(leftColumn.details.content).toMatchObject({ props: { feature: { properties: { osm_id: 2 } } } })
  expect(webAddress('www.molsheim.fr')).toBe('https://www.molsheim.fr')
  expect(webAddress('http://molsheim.fr')).toBe('http://molsheim.fr')
})
