// Fork: a clicked contour line's card: its height, and that it closes round lower ground.
import type { ReactNode } from 'react'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import { formatHeight } from '../../services/elevation.ts'
import { DetailsCard } from '../../ui/details.tsx'
import { CONTOURS_SOURCE } from './terrain.constants.ts'

/** The card of a contour line; undefined for any other feature. */
export function contourCard(
  feature: Pick<MapGeoJSONFeature, 'source' | 'properties'>
): ReactNode | undefined {
  if (feature.source !== CONTOURS_SOURCE) return undefined
  const { ele, depression } = feature.properties
  const title = depression
    ? t('contours.hollow', 'Contour line (hollow)')
    : t('contours.line', 'Contour line')
  return (
    <DetailsCard title={title} rows={[[t('terrain.elevation', 'Elevation'), formatHeight(Number(ele))]]} />
  )
}
