// Fork: critical sites from OSM (scripts/osm_object_kinds.py, schema/fork/sites.sql, the "sites"
// Tegola map): an icon per kind (web/src/icons/site_*.svg, made by
// scripts/make_site_icons.py) and a light area for sites mapped as areas. One layer
// per category, so the layer switcher and the key can hide each.
import { ExpressionSpecification } from 'maplibre-gl'
import { interpolate, zoom } from '../../../style/stylehelpers.ts'
import { LayerSpecificationWithZIndex } from '../../../style/types.ts'
import { text_paint, font } from '../../../style/common.ts'
import { COUNTS } from '../../ui/key/counted-groups.ts'
import { SAME_FEATURES_AS } from '../../ui/key/feature-hider.ts'
import { NOT_A_SITE_OF_ITS_OWN } from './parts.constants.ts'
import { LAYER_IDS, all_kinds, kind_icon, shared_kinds, site_colours, site_kinds } from './kinds.ts'
import { SHELTER, shelterIcons, shelterLayers } from './shelters.ts'
import { entryIsShown } from '../../services/shown-entries.ts'

// Must match scripts/make_site_icons.py.
/** A site's area: light, lighter close in (its icon says what it is); over imagery
 * (whose colours would swallow it) a little more (index.ts). */
export const area_opacity = interpolate(zoom, [
  [8, 0.18],
  [16, 0.08]
])
export const AREA_OPACITY_OVER_IMAGERY = 0.2
/** Its outline: what shows where the fill is too light to see. */
const AREA_OUTLINE_WIDTH = 1.5
const AREA_OUTLINE_OPACITY = 0.8

/** A category's area layer (its fill: index.ts follows the background with it). */
export const area_layer_id = (category: string) => `${category_layer(category)}_area`

/** A category's icons' layer; its other layers' names start with it. */
export const category_layer = (category: string) => LAYER_IDS[category] ?? `sites_${category}`

/** A dam that is a power plant too (the tiles say so), while Power draws it. */
const DRAWN_AS_A_PLANT: ExpressionSpecification = ['all', ['has', 'power_plant'], entryIsShown('power_')]

/** The sites of a category's own, but the dams the Power layer draws. */
function own_sites(category: string): ExpressionSpecification {
  const own: ExpressionSpecification = ['==', ['get', 'category'], category]
  return category === 'water' ? ['all', own, ['!', DRAWN_AS_A_PLANT]] : own
}

/** A category's sites: its own, and the shared kinds it lists (drawn by each
 * category listing them, so either layer shows them). */
function of_category(category: string): ExpressionSpecification {
  const shared = site_kinds[category].filter((kind) => shared_kinds.includes(kind))
  const own = own_sites(category)
  if (!shared.length) return own
  return ['any', own, ['in', ['get', 'kind'], ['literal', shared]]]
}

const site_icon: ExpressionSpecification = [
  'match',
  ['get', 'kind'],
  ...all_kinds.flatMap((kind) => [kind, kind_icon(kind)]),
  'site_government'
] as unknown as ExpressionSpecification

/** Groups of kinds drawn in a colour of their own within their category, and
 * grouped apart (site_group in schema/fork/site-points.sql): disused military grey among
 * the military's green (their icons too: scripts/make_site_icons.py). */
const GROUP_COLOURS: { [group: string]: string } = { military_disused: '#8D8D8D' }

/** The kinds in those groups. */
const KIND_GROUPS: { [kind: string]: string } = {
  military_disused: 'military_disused',
  military_airfield_disused: 'military_disused'
}

/** A category's areas' colour: its own, but for kinds with their own. */
/** The military's green, grey for disused kinds (a base's parts: parts.ts). */
export function military_colour(): string | ExpressionSpecification {
  return area_colour('military', site_colours.military)
}

function area_colour(category: string, colour: string): string | ExpressionSpecification {
  const own = site_kinds[category].filter((kind) => KIND_GROUPS[kind])
  if (!own.length) return colour
  return [
    'match',
    ['get', 'kind'],
    ...own.flatMap((kind) => [kind, GROUP_COLOURS[KIND_GROUPS[kind]]]),
    colour
  ] as unknown as ExpressionSpecification
}

/** A category's outlines' colour: its areas', and a shared kind's in its own
 * category's (a military airfield's green under Transport too). */
function outline_colour(category: string, colour: string): string | ExpressionSpecification {
  const own = area_colour(category, colour)
  if (!site_kinds[category].some((kind) => shared_kinds.includes(kind))) return own
  const others = Object.entries(site_colours).filter(([other]) => other !== category)
  return [
    'match',
    ['get', 'category'],
    ...others.flatMap(([other, other_colour]) => [other, area_colour(other, other_colour)]),
    own
  ] as unknown as ExpressionSpecification
}

/** A group's disc: its category's, or that of the group of kinds with their own
 * colour it holds (grouped apart, so a group holding one holds only its kinds). */
function group_icon(category: string): string | ExpressionSpecification {
  const own = site_kinds[category].filter((kind) => KIND_GROUPS[kind])
  if (!own.length) return `site_group_${category}`
  const holds = (kind: string) => ['<=', 0, ['index-of', `,${kind}:`, ['coalesce', ['get', 'kinds'], '']]]
  return [
    'case',
    ...own.flatMap((kind) => [holds(kind), `site_group_${KIND_GROUPS[kind]}`]),
    `site_group_${category}`
  ] as unknown as ExpressionSpecification
}

// Groups are drawn larger the more sites they stand for: their icon and text size
// for counts from 2, 10, 100 and 1000.
const group_steps: [number, number, number][] = [
  [2, 0.6, 10],
  [10, 0.75, 11],
  [100, 0.9, 12],
  [1000, 1.05, 13]
]

// By count: ['step', count, a(2), 10, a(10), 100, a(100)...]
function by_group_size(value: (icon_size: number, text_size: number) => unknown): ExpressionSpecification {
  return [
    'step',
    ['get', 'count'],
    value(group_steps[0][1], group_steps[0][2]),
    ...group_steps.slice(1).flatMap(([count, icon_size, text_size]) => [count, value(icon_size, text_size)])
  ] as unknown as ExpressionSpecification
}

function area_layers(category: string, colour: string): LayerSpecificationWithZIndex[] {
  return [
    {
      id: area_layer_id(category),
      zorder: 4,
      source: 'sites',
      'source-layer': 'sites_area',
      // The same sites as the icons: their key rows hide the areas too.
      metadata: { [SAME_FEATURES_AS]: 'sites_point' },
      // A base's building and zone parts: parts.ts.
      filter: ['all', own_sites(category), ['!', NOT_A_SITE_OF_ITS_OWN]],
      type: 'fill',
      paint: {
        'fill-color': area_colour(category, colour),
        'fill-opacity': area_opacity
      }
    },
    {
      // The outline also for the shared kinds (a military airfield's under Transport
      // alone); the fill only once (twice would darken it).
      id: `${area_layer_id(category)}_outline`,
      zorder: 4,
      source: 'sites',
      'source-layer': 'sites_area',
      // The same sites as the icons: their key rows hide the areas too.
      metadata: { [SAME_FEATURES_AS]: 'sites_point' },
      filter: ['all', of_category(category), ['!', NOT_A_SITE_OF_ITS_OWN]],
      type: 'line',
      paint: {
        'line-color': outline_colour(category, colour),
        'line-width': AREA_OUTLINE_WIDTH,
        'line-opacity': AREA_OUTLINE_OPACITY
      }
    }
  ]
}

// Icons, all shown (overlapping if need be): below zoom 14, nearby sites of the
// same category come as one group (site_points in schema/fork/site-points.sql), drawn by
// the _group layer. Important sites are larger and labelled; the rest are
// labelled from zoom 15.
export function icon_layer(
  id: string,
  sites: ExpressionSpecification,
  icon: string | ExpressionSpecification
): LayerSpecificationWithZIndex {
  return {
    id,
    zorder: 590,
    source: 'sites',
    'source-layer': 'sites_point',
    filter: ['all', sites, ['!', ['has', 'count_label']], ['!', NOT_A_SITE_OF_ITS_OWN]],
    type: 'symbol',
    paint: text_paint,
    layout: {
      'icon-image': icon,
      'icon-size': [
        'interpolate',
        ['linear'],
        zoom,
        4,
        ['case', ['==', ['get', 'importance'], 0], 0.45, 0.35],
        14,
        ['case', ['==', ['get', 'importance'], 0], 0.85, 0.65],
        18,
        0.9
      ],
      'icon-allow-overlap': true,
      'symbol-sort-key': ['-', 2, ['get', 'importance']],
      'text-field': [
        'step',
        zoom,
        ['case', ['==', ['get', 'importance'], 0], ['get', 'name'], ''],
        15,
        ['get', 'name']
      ],
      'text-font': font,
      'text-size': 11,
      'text-offset': [0, 1.3],
      'text-anchor': 'top',
      'text-optional': true,
      'text-max-width': 9
    }
  }
}

// A group: a disc in the category's colour with how many sites it stands for,
// larger for more (groups of different categories in one place are spread out
// by site_points). Clicking one zooms in (openinframap.ts). Its kinds' icons: the
// key hiding a kind counts only the others (ui/key/counted-groups.ts).
function group_layer(category: string): LayerSpecificationWithZIndex {
  return {
    id: `${category_layer(category)}_group`,
    zorder: 591,
    metadata: {
      [COUNTS]: Object.fromEntries(
        site_kinds[category].map((kind) => [kind, shelterIcons(kind) ?? kind_icon(kind)])
      )
    },
    source: 'sites',
    'source-layer': 'sites_point',
    filter: ['all', ['==', ['get', 'category'], category], ['has', 'count_label']],
    type: 'symbol',
    paint: {
      'text-color': '#fff'
    },
    layout: {
      'icon-image': group_icon(category),
      'icon-size': by_group_size((icon_size) => icon_size),
      'icon-allow-overlap': true,
      'text-allow-overlap': true,
      'text-ignore-placement': true,
      'text-field': ['get', 'count_label'],
      'text-font': font,
      'text-size': by_group_size((_, text_size) => text_size)
    }
  }
}

export default function layers(): LayerSpecificationWithZIndex[] {
  return Object.entries(site_colours).flatMap(([category, colour]) =>
    category === SHELTER
      ? [...shelterLayers(icon_layer), group_layer(category)]
      : [
          ...area_layers(category, colour),
          icon_layer(category_layer(category), of_category(category), site_icon),
          group_layer(category)
        ]
  )
}
