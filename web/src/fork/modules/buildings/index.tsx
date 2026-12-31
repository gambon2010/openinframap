// Fork: building outlines, a layer to switch on (Data layers → Background map →
// Buildings), over the map and over satellite imagery, filled like roofs over
// imagery and raised in the 3D view (look.ts). Every building from zoom 15; zoomed
// out (12 to 14) those big enough to see there (fork/core/buildings.ts), all from the
// background map. Clickable anywhere inside: its details (height, area), and My
// layers' copy tool makes it an item of your own. Their
// numbers ("WIS-47") a layer of their own (numbers.tsx).
import { Layer, LayerGroup } from '@russss/maplibregl-layer-switcher'
import { useMemo } from 'react'
import type { Map, MapGeoJSONFeature } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import { formatArea } from '../../core/geo.ts'
import {
  BUILDINGS_PREFIX,
  BUILDINGS_SWITCHER_ID,
  buildingNames,
  buildingOutline,
  isBuildingLayer,
  outlineArea
} from '../../core/buildings.ts'
import { ForkModule } from '../../types.ts'
import { DetailsCard, type DetailsRow } from '../../ui/details.tsx'
import { useLoaded } from '../../ui/react/use-loaded.ts'
import { addSettingsSection } from '../../ui/settings.tsx'
import { buildingLayers, followLook } from './look.ts'
import { LabelSetting, followSlivers, numbersLayers } from './numbers.tsx'
import { NUMBERS_LAYER } from './buildings.constants.ts'

/** Its section's place in Settings: first. */
const SETTINGS_ORDER = 0

let theMap: Map | undefined

const buildings: ForkModule = {
  layers: () => [...buildingLayers(), ...numbersLayers()],

  switcherGroups: () => [
    new LayerGroup(t('layers.background-map', 'Background map'), [
      new Layer(BUILDINGS_SWITCHER_ID, t('layers.buildings', 'Buildings'), BUILDINGS_PREFIX, false),
      new Layer(NUMBERS_LAYER, t('layers.building-numbers', 'Building numbers'), NUMBERS_LAYER, false)
    ])
  ],

  init: ({ map }) => {
    theMap = map
    followLook(map)
    followSlivers(map)
    addSettingsSection({ content: <LabelSetting map={map} />, order: SETTINGS_ORDER })
  },

  // A click on a number opens its building.
  labelLayers: () => [NUMBERS_LAYER],

  popup: {
    card: (feature) => (isBuildingLayer(feature.layer.id) ? <BuildingCard feature={feature} /> : undefined),
    title: (feature) => (isBuildingLayer(feature.layer.id) ? buildingTitle() : undefined)
  }
}

const buildingTitle = () => t('buildings.building', 'Building')

/** What there is to say about a building: little (the background map keeps its
 * outline, height and kind), plus its area on the ground; its name as the title and its
 * number once the backend has answered. */
function BuildingCard({ feature }: { feature: MapGeoJSONFeature }) {
  const named = useLoaded(buildingNames, feature)
  const area = useMemo(() => groundArea(feature), [feature])
  const { height, height_source, min_height } = feature.properties
  const from = height_source === 'ign' ? ' (IGN)' : ''
  const rows: DetailsRow[] = [
    [t('buildings.number', 'Number'), named?.number],
    [t('buildings.height', 'Height'), typeof height === 'number' && `${Math.round(height)} m${from}`],
    [
      t('buildings.starts-at', 'Starts at'),
      typeof min_height === 'number' && min_height > 0 && `${Math.round(min_height)} m`
    ],
    [t('buildings.area', 'Area (on the ground)'), area && formatArea(area)]
  ]
  return <DetailsCard title={named?.name ?? buildingTitle()} rows={rows} />
}

/** Square metres: zoomed out, measured whole when the tiles were made; closer, from
 * the outline joined across tiles. */
function groundArea(feature: MapGeoJSONFeature): number | undefined {
  const measuredWhenMade = feature.properties.area_m2
  if (typeof measuredWhenMade === 'number') return measuredWhenMade
  const outline = (theMap && buildingOutline(theMap, feature)) || feature.geometry
  if (outline.type !== 'Polygon' && outline.type !== 'MultiPolygon') return undefined
  return outlineArea(outline)
}

export default buildings
