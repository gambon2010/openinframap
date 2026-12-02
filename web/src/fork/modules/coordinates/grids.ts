// Fork: coordinates on the grids French maps and surveyors use, found by the search box
// (spec 10.113, part D): Lambert-93 ("1050000 6840000", IGN's maps and the cadastre)
// and UTM ("32U 401234 5381234"), turned into degrees by proj4.
import proj4 from 'proj4'
import type { SearchResult, ISearchProvider } from '../../../search/search.ts'
import { t } from '../../core/i18n.ts'
import { LAMBERT_93, LAMBERT_93_X, LAMBERT_93_Y, UTM_EASTING, UTM_NORTHING } from './grids.constants.ts'

export interface GridPoint {
  latitude: number
  longitude: number
  grid: 'lambert93' | 'utm'
}

// Two numbers in metres, apart by spaces or a comma; a Lambert-93 label before them.
const LAMBERT = /^(?:l(?:ambert)?\s*-?\s*93\s*:?\s*)?(\d{6,7}(?:[.,]\d+)?)\s*[,;\s]\s*(\d{7}(?:[.,]\d+)?)$/i
// A zone (1 to 60), its latitude band's letter (N and after: north), then easting and
// northing, each maybe followed by E or N.
const UTM = /^(\d{1,2})\s*([C-HJ-NP-X])\s+(\d{6}(?:\.\d+)?)\s*e?\s*[,;\s]\s*(\d{1,8}(?:\.\d+)?)\s*n?$/i
const NORTHERN_BANDS_FROM = 'N'
const ZONES = 60

/** The point a query's Lambert-93 or UTM coordinates name, else null. */
export function parseGrid(query: string): GridPoint | null {
  return parseLambert93(query.trim()) ?? parseUtm(query.trim())
}

function parseLambert93(query: string): GridPoint | null {
  const found = LAMBERT.exec(query)
  if (!found) return null
  const x = metres(found[1])
  const y = metres(found[2])
  if (!within(x, LAMBERT_93_X) || !within(y, LAMBERT_93_Y)) return null
  const [longitude, latitude] = proj4(LAMBERT_93, 'WGS84', [x, y])
  return { latitude, longitude, grid: 'lambert93' }
}

function parseUtm(query: string): GridPoint | null {
  const found = UTM.exec(query)
  if (!found) return null
  const zone = Number(found[1])
  const north = found[2].toUpperCase() >= NORTHERN_BANDS_FROM
  const easting = metres(found[3])
  const northing = metres(found[4])
  if (zone < 1 || zone > ZONES || !within(easting, UTM_EASTING) || !within(northing, UTM_NORTHING))
    return null
  const projection = `+proj=utm +zone=${zone}${north ? '' : ' +south'} +datum=WGS84 +units=m +no_defs`
  const [longitude, latitude] = proj4(projection, 'WGS84', [easting, northing])
  return { latitude, longitude, grid: 'utm' }
}

function metres(text: string): number {
  return Number(text.replace(',', '.'))
}

function within(value: number, [lowest, highest]: readonly [number, number]): boolean {
  return value >= lowest && value <= highest
}

export class GridSearch implements ISearchProvider {
  async search(query: string): Promise<SearchResult[]> {
    const found = parseGrid(query)
    if (!found) return []
    const description =
      found.grid === 'lambert93'
        ? t('search.grid.lambert93', 'Lambert-93 coordinates')
        : t('search.grid.utm', 'UTM coordinates')
    return [
      {
        latitude: Number(found.latitude.toFixed(6)),
        longitude: Number(found.longitude.toFixed(6)),
        name: query.trim().toUpperCase(),
        score: 1,
        description
      }
    ]
  }
}
