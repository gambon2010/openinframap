// Fork: a clicked thing's height in its details ("Elevation 312 m"), from the
// terrain (services/elevation.ts): a point's own; an area's at its middle; none for a
// line (its heights are a profile: the line of sight planned, docs/plans/archive/terrain.md).
import { useMemo } from 'react'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import type { Geometry, Polygon, MultiPolygon, Position } from 'geojson'
import booleanPointInPolygon from '@turf/boolean-point-in-polygon'
import { t } from '../../core/i18n.ts'
import { formatHeight, groundAt } from '../../services/elevation.ts'
import { DetailsLine } from '../../ui/details.tsx'
import { useLoaded } from '../../ui/react/use-loaded.ts'

type HeightPlace = { lng: number; lat: number; middle: boolean }

/** Where a thing's height is read: a point itself; an area the middle of its box when
 * that's inside it (not in a ring's hole, nor beside a crescent); otherwise none. */
export function heightPlace(geometry: Geometry): HeightPlace | null {
  if (geometry.type === 'Point')
    return { lng: geometry.coordinates[0], lat: geometry.coordinates[1], middle: false }
  if (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon') return null
  const [lng, lat] = boxMiddle(geometry)
  return booleanPointInPolygon([lng, lat], geometry) ? { lng, lat, middle: true } : null
}

function boxMiddle(area: Polygon | MultiPolygon): Position {
  const points = (area.type === 'Polygon' ? [area.coordinates] : area.coordinates).flat(2)
  const lngs = points.map((p) => p[0])
  const lats = points.map((p) => p[1])
  return [(Math.min(...lngs) + Math.max(...lngs)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2]
}

/** The height as a row of the details' table, once the backend answers (nothing where
 * there's no terrain). */
export function HeightRow({ feature }: { feature: MapGeoJSONFeature }) {
  const place = useMemo(() => heightPlace(feature.geometry), [feature])
  const metres = useLoaded(heightAt, place ? `${place.lng},${place.lat}` : '')
  if (!place || metres === null) return null
  const label = place.middle
    ? t('terrain.elevation-middle', 'Elevation (middle)')
    : t('terrain.elevation', 'Elevation')
  return <DetailsLine label={label} value={formatHeight(metres)} />
}

/** The ground's height at "lng,lat" ('': nowhere). */
async function heightAt(place: string): Promise<number | null> {
  if (!place) return null
  const [lng, lat] = place.split(',').map(Number)
  return (await groundAt(lng, lat)).elevation
}
