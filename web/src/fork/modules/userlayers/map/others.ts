// Fork: what the others have selected (state/presence.ts), as map features: an outline in
// their colour and their name at its top (overlay-layers.ts draws them).
import type { Person } from '../../../services/live.ts'
import type { UserFeature, UserLayer } from '../model/model.ts'
import { personColour } from '../model/people.ts'

export interface OthersItem {
  feature: UserFeature
  name: string
  colour: string
}

/** The items they've selected, among the layers shown. */
export function othersItems(
  people: Person[],
  layers: Map<string, UserLayer>,
  hidden: Set<string>
): OthersItem[] {
  return people.flatMap(({ id, name, selected }) =>
    selected.flatMap(({ layer, item }) => {
      const feature = hidden.has(layer) ? undefined : layers.get(layer)?.features.get(item)
      return feature ? [{ feature, name, colour: personColour(id) }] : []
    })
  )
}

type Nested = GeoJSON.Position | Nested[]

/** Every point of a shape's coordinates, however deep. */
function positions(coordinates: Nested): GeoJSON.Position[] {
  if (typeof coordinates[0] === 'number') return [coordinates as GeoJSON.Position]
  return (coordinates as Nested[]).flatMap(positions)
}

const pointsOf = ({ geometry }: GeoJSON.Feature) =>
  geometry.type === 'GeometryCollection' ? [] : positions(geometry.coordinates)

/** Its outline (`shapes`), coloured, with the name at the highest point. */
export function signed(shapes: GeoJSON.Feature[], { name, colour }: OthersItem): GeoJSON.Feature[] {
  const points = shapes.flatMap(pointsOf)
  if (!points.length) return []
  const top = points.reduce((highest, point) => (point[1] > highest[1] ? point : highest))
  return [
    ...shapes.map(({ geometry }): GeoJSON.Feature => ({ type: 'Feature', geometry, properties: { colour } })),
    { type: 'Feature', geometry: { type: 'Point', coordinates: top }, properties: { colour, name } }
  ]
}
