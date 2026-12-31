// Fork: shelters (schema/fork/site-kinds.sql oim_shelter_kind, official-sites.sql): one sign, a
// colour and a key row a type. A shelter may be of several types ("shelter_homeless_women"):
// each type has its own layer, so it's drawn while any of them is ticked.
import type { ExpressionSpecification } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import type { LayerSpecificationWithZIndex } from '../../../style/types.ts'

export const SHELTER = 'shelter'
export const SHELTER_COLOUR = '#5C6BC0'
/** In the order the key lists them; the last is drawn on top. */
export const SHELTER_TYPES = ['residence', 'homeless', 'asylum', 'children', 'women']

export const shelterKind = (type: string) => `${SHELTER}_${type}`
const shelterIcon = (type: string) => `site_${SHELTER}_${type}`

/** Every kind there can be: each set of types, in alphabetical order as the database's. */
export const SHELTER_KINDS = [...SHELTER_TYPES]
  .sort()
  .reduce<string[][]>((sets, type) => [...sets, ...sets.map((set) => [...set, type])], [[]])
  .filter((set) => set.length)
  .map((set) => shelterKind(set.join('_')))

/** A shelter's types, from its kind; none for another site. */
function typesOf(kind: string): string[] {
  const [category, ...types] = kind.split('_')
  return category === SHELTER ? types : []
}

/** The key rows' icons that show a shelter; undefined for another site. */
export function shelterIcons(kind: string): string[] | undefined {
  const types = typesOf(kind)
  return types.length ? types.map(shelterIcon) : undefined
}

export function shelterLabel(kind: string): string {
  const labels: Record<string, string> = {
    residence: t('sites.shelter.residence', 'Social residence, boarding house'),
    homeless: t('sites.shelter.homeless', 'Shelter for homeless people, emergency'),
    asylum: t('sites.shelter.asylum', 'Asylum seekers and refugees'),
    children: t('sites.shelter.children', "Children's and teenagers' home"),
    women: t('sites.shelter.women', 'Women, victims of violence')
  }
  return typesOf(kind)
    .map((type) => labels[type])
    .join('; ')
}

type IconLayer = (id: string, sites: ExpressionSpecification, icon: string) => LayerSpecificationWithZIndex

/** A layer a type. No areas: a shelter's would stay when its rows are unticked. */
export function shelterLayers(iconLayer: IconLayer): LayerSpecificationWithZIndex[] {
  return SHELTER_TYPES.map((type) => {
    const kinds = SHELTER_KINDS.filter((kind) => typesOf(kind).includes(type))
    return iconLayer(
      `sites_${SHELTER}_${type}`,
      ['in', ['get', 'kind'], ['literal', kinds]],
      shelterIcon(type)
    )
  })
}
