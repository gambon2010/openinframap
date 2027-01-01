// Fork: buildings' interiors from OpenStreetMap (docs/plans/archive/indoor-maps.md; the data:
// scripts/import-indoor.sh). What has a floor plan is tinted violet while building
// outlines are shown (underground places outside any building dashed, clicked for
// their own details); a building's details offer its floors (chips: one shown at a
// time, clicked again to hide it), the map under a floor shown hidden, and list
// what's inside it by floor; clicking a line pins it, on its floor.
import { useMemo, useState } from 'react'
import type { Map as MapLibreMap, MapGeoJSONFeature } from 'maplibre-gl'
import { BACKEND_BASE_URL, OIM_TILES } from '../../config.ts'
import { buildingId, isBuildingLayer, somePoint } from '../../core/buildings.ts'
import { t } from '../../core/i18n.ts'
import type { ForkModule } from '../../types.ts'
import { DetailsCard, DetailsTable, addDetailsExtra } from '../../ui/details.tsx'
import { FloorChips } from '../../ui/floor-chips.tsx'
import { leftColumn } from '../../ui/left-column.tsx'
import { placeRows } from '../../ui/place-card.tsx'
import { useLoaded } from '../../ui/react/use-loaded.ts'
import { coverFilter, floorFilter, withFloor, type ShownFloors } from './floors.ts'
import { floorLabel } from '../../core/floor-plan.ts'
import type { BuildingInside, InsideItem } from './indoor.types.ts'
import * as look from './indoor.constants.ts'
import { byFloor, firstLevel, itemLabel, whatOf } from './inside.ts'
import { indoorLayers } from './style.ts'
import './indoor.css'

let theMap: MapLibreMap | undefined
let shown: ShownFloors = new Map()

const indoor: ForkModule = {
  sources: () => ({
    [look.INDOOR_SOURCE]: {
      type: 'vector',
      tiles: [`${OIM_TILES}/indoor/{z}/{x}/{y}.pbf`],
      minzoom: look.INDOOR_MIN_ZOOM,
      maxzoom: look.INDOOR_MAX_ZOOM
    }
  }),
  layers: indoorLayers,
  // The buildings' tint and outline, and a floor's plan: a click opens the building
  // (or underground place) under them, where its floors are.
  labelLayers: () => [
    look.TINT_LAYER,
    look.TINT_OUTLINE_LAYER,
    look.PLACE_OUTLINE_LAYER,
    look.COVER_LAYER,
    ...look.FLOOR_LAYERS
  ],
  init: ({ map }) => {
    theMap = map
    addDetailsExtra('section', Inside)
  },
  popup: {
    card: (feature) => (feature.layer.id === look.PLACE_LAYER ? <PlaceCard feature={feature} /> : undefined)
  }
}

/** A building's or underground place's floors and what's inside, under its details. */
function Inside({ feature }: { feature: MapGeoJSONFeature }) {
  const place = useMemo(() => insideQuery(feature), [feature])
  const found = useLoaded(insideOf, place?.query ?? '')
  const [level, setLevel] = useState(() => (place ? (shown.get(place.building) ?? null) : null))
  if (!place || !found) return null
  const show = (chosen: number | null) => {
    showFloor(place.building, chosen)
    setLevel(chosen)
  }
  const pin = (item: InsideItem) => {
    leftColumn.highlight.showPoint(item.at[0], item.at[1])
    const its = firstLevel(item)
    if (its !== null && found.levels.includes(its)) show(its)
  }
  return (
    <>
      {found.levels.length > 0 && <FloorChips levels={found.levels} shown={level} onShow={show} />}
      {found.inside.length > 0 && <InsideList items={found.inside} onPin={pin} />}
    </>
  )
}

/** The building a clicked feature is, and what to ask the backend; null for anything
 * else. */
function insideQuery(feature: MapGeoJSONFeature): { building: number; query: string } | null {
  const building = interiorOf(feature)
  const at = somePoint(feature.geometry)
  if (building === undefined || !at) return null
  const point = new URLSearchParams({ lon: String(at[0]), lat: String(at[1]) })
  return { building, query: `${building}?${point}` }
}

/** The building (the background map's id) or underground place (negative) a clicked
 * feature is; undefined for anything else. */
function interiorOf(feature: MapGeoJSONFeature): number | undefined {
  if (isBuildingLayer(feature.layer.id)) return buildingId(feature)
  if (feature.layer.id === look.PLACE_LAYER) return Number(feature.properties.building_id)
  return undefined
}

/** Its floors and what's inside (the backend's /indoor/building); null when the
 * backend is out of reach. */
async function insideOf(query: string): Promise<BuildingInside | null> {
  if (!query) return null
  try {
    const response = await fetch(`${BACKEND_BASE_URL}/indoor/building/${query}`)
    return response.ok ? ((await response.json()) as BuildingInside) : null
  } catch {
    // Out of reach: the details as they are.
    return null
  }
}

/** "What's inside", a floor at a time; a line clicked: `onPin`. */
function InsideList({ items, onPin }: { items: InsideItem[]; onPin: (item: InsideItem) => void }) {
  const groups = byFloor(items)
  // A building whose things have no floor written: no "Floor not given" heading.
  const headed = !(groups.length === 1 && groups[0].level === null)
  return (
    <section className="oim-indoor-inside">
      <h3>{t('indoor.inside', 'What’s inside')}</h3>
      {groups.map((group) => (
        <div key={group.level} className="oim-indoor-group">
          {headed && (
            <h4>
              {floorHeading(group.level)}
              <small>{group.lines.length}</small>
            </h4>
          )}
          {group.lines.map(({ item, count }, at) => (
            <InsideLine key={at} item={item} count={count} onPin={onPin} />
          ))}
        </div>
      ))}
    </section>
  )
}

function floorHeading(level: number | null): string {
  return level === null ? t('indoor.floor-not-given', 'Floor not given') : floorLabel(level)
}

interface InsideLineProps {
  item: InsideItem
  count: number
  onPin: (item: InsideItem) => void
}

/** A line: its name (×4 for four alike), then what it is when known. Clicked, it's shown on
 * the map, and what's known of it under the line (hours, phone...); again, folded. */
function InsideLine({ item, count, onPin }: InsideLineProps) {
  const [unfolded, setUnfolded] = useState(false)
  const click = () => {
    if (!unfolded) onPin(item)
    setUnfolded(!unfolded)
  }
  const name = count > 1 ? `${itemLabel(item)} ×${count}` : itemLabel(item)
  const what = whatOf(item)
  return (
    <>
      <button type="button" className="oim-indoor-item" aria-expanded={unfolded} onClick={click}>
        <span>{name}</span>
        {what && <small>{what}</small>}
      </button>
      {unfolded && (
        <div className="oim-indoor-details">
          <DetailsTable rows={placeRows(item.details)} />
        </div>
      )}
    </>
  )
}

/** A building's floor drawn, the map under it hidden (null: its interior hidden). */
function showFloor(building: number, level: number | null) {
  shown = withFloor(shown, building, level)
  if (!theMap) return
  const filter = floorFilter(shown)
  for (const id of look.FLOOR_LAYERS) if (theMap.getLayer(id)) theMap.setFilter(id, filter)
  if (theMap.getLayer(look.COVER_LAYER)) theMap.setFilter(look.COVER_LAYER, coverFilter(shown))
}

/** An underground place outside any building: its name; its floors and what's inside
 * are added like a building's. */
function PlaceCard({ feature }: { feature: MapGeoJSONFeature }) {
  const kind = t('indoor.underground-place', 'Underground place')
  const { name } = feature.properties
  if (!name) return <DetailsCard title={kind} />
  return <DetailsCard title={String(name)} rows={[[t('indoor.what', 'What'), kind]]} />
}

export default indoor
