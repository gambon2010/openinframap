import { describe, expect, it } from 'vitest'
import type { FeatureProps } from '../model/model.ts'
import {
  FeatureState,
  featureFields,
  featureFromFields,
  LayerState,
  mergeFeature,
  mergeLayer
} from './merge.ts'
import cases from './merge-cases.json'

type Sides<T> = [T | null, T | null, T | null]

const item = (props: Record<string, unknown>, coords = [7, 48], layerId = 'L'): FeatureState => ({
  layerId,
  feature: {
    type: 'Feature',
    id: 'f',
    geometry: { type: 'Point', coordinates: coords },
    properties: { kind: 'symbol', ...props }
  }
})

const SIDC = 'SFGPUCI----D---'

describe('merging an item field by field', () => {
  const base = item({ name: 'Alpha', sidc: SIDC, modifiers: { T: '1', H: 'x' } })

  it('fields go back into an item unchanged', () => {
    expect(featureFromFields('f', featureFields(base))).toEqual(base)
  })
})

/** An item as the server's log keeps it, as merge-cases.json has them. */
interface LoggedItem {
  id: string
  layer_id: string
  geometry: GeoJSON.Geometry
  properties: FeatureProps
}
type LoggedLayer = LayerState & { id: string }

const asItem = (logged: LoggedItem | null): FeatureState | null =>
  logged && {
    layerId: logged.layer_id,
    feature: { type: 'Feature', id: logged.id, geometry: logged.geometry, properties: logged.properties }
  }
const asLayer = (logged: LoggedLayer | null): LayerState | null =>
  logged && { name: logged.name, style: logged.style }

const isLayer = (side: object | null) => side !== null && 'style' in side

// The backend's merge (web-backend/src/fork/userdata/merge.py) is checked with them too.
describe('the cases shared with the backend', () => {
  it.each(cases)('$name', ({ base, mine, theirs, merged, conflicts }) => {
    const sides = [base, mine, theirs]
    const result = sides.some(isLayer)
      ? mergeLayer(...(sides.map((side) => asLayer(side as LoggedLayer | null)) as Sides<LayerState>))
      : mergeFeature('f', ...(sides.map((side) => asItem(side as LoggedItem | null)) as Sides<FeatureState>))
    expect(result.conflicts).toEqual(conflicts)
    // Deleted on one side and changed on the other: each merge has its own answer.
    if (merged === undefined) return
    expect(result.merged).toEqual(
      isLayer(merged) ? asLayer(merged as LoggedLayer) : asItem(merged as LoggedItem)
    )
  })
})
