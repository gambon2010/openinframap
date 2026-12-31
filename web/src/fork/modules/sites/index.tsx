// Fork: critical sites from OSM (scripts/osm_object_kinds.py, schema/fork/sites.sql, Tegola's
// "sites" map). Everything the map needs for them, as one fork module.
import { t } from '../../core/i18n.ts'
import { Layer, LayerGroup } from '@russss/maplibregl-layer-switcher'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { ForkModule, KeyRow, KeySection } from '../../types.ts'
import { OIM_ATTRIBUTION, OIM_TILES } from '../../config.ts'
import { DetailsLine, addDetailsExtra } from '../../ui/details.tsx'
import { KeySprite } from '../../ui/key/key-data.tsx'
import layers, { AREA_OPACITY_OVER_IMAGERY, area_layer_id, area_opacity } from './style.ts'
import {
  HIDDEN_AT_FIRST,
  LAYER_IDS,
  key_icons,
  key_kinds,
  site_colours,
  site_kinds,
  site_kind_label,
  site_category_label
} from './kinds.ts'
import { followBackground } from '../../services/background.ts'
import { tellShownEntries } from '../../services/shown-entries.ts'
import { facilityKey, facilityLayers, recolourFacilities } from './petroleum.tsx'
import { PART_ROOF_LAYER, followView3d, partLabel, partLayers, partsSummary } from './parts.ts'
import { SHELTER } from './shelters.ts'
import { contentLabel } from './tanks.ts'
import { ContactRows, OfficialEntries, doubtfulLabel } from './official.tsx'
import { VesselsRow } from './vessels.tsx'
import { basisLabel, siteNote } from './why.ts'
import { PART_ROOF_OPACITY } from './parts.constants.ts'

const sites: ForkModule = {
  sources: () => ({
    sites: {
      type: 'vector',
      tiles: [`${OIM_TILES}/sites/{z}/{x}/{y}.pbf`],
      minzoom: 4,
      maxzoom: 17,
      attribution: OIM_ATTRIBUTION
    }
  }),

  layers: () => [...layers(), ...partLayers(), ...facilityLayers()],

  switcherGroups: () => [
    new LayerGroup(t('layers.sites', 'Critical sites'), [
      new Layer('H', t('sites.category.health', 'Health and emergency'), 'sites_health', false),
      new Layer('shelters', t('sites.category.shelter', 'Shelters, social housing'), 'sites_shelter', false),
      new Layer('N', t('sites.category.police', 'Police, gendarmerie, customs'), 'sites_police', false),
      new Layer(
        'G',
        t('sites.category.government', 'Government and public services'),
        'sites_government',
        false
      ),
      new Layer('R', t('sites.category.religion', 'Places of worship'), 'sites_religion', false),
      new Layer('F', t('sites.category.fuel', 'Fuel'), 'sites_fuel', false),
      new Layer('V', t('sites.category.transport', 'Transport hubs'), 'sites_transport', false),
      new Layer('M', t('sites.category.military', 'Military'), 'sites_military', false),
      new Layer('U', t('sites.category.food', 'Food supply'), 'sites_food', false),
      new Layer('Q', t('sites.category.waste-weather', 'Waste and weather'), 'sites_water_waste', false)
    ])
  ],

  init: ({ map, clickRouter, primaryLayers, layerSwitcher }) => {
    recolourFacilities(map)
    tellShownEntries(map, layerSwitcher)
    addDetailsExtra('row', VesselsRow)
    addDetailsExtra('row', ContactRows)
    addDetailsExtra('section', OfficialEntries)
    // The areas' fill a little stronger over imagery, the parts' roofs see-through
    // (bug: this waited for the map's load event, already past when modules start,
    // so it never ran).
    for (const category of Object.keys(site_colours).filter((category) => category !== SHELTER))
      followBackground(map, area_layer_id(category), 'fill-opacity', {
        map: area_opacity,
        imagery: AREA_OPACITY_OVER_IMAGERY
      })
    followBackground(map, PART_ROOF_LAYER, 'fill-opacity', PART_ROOF_OPACITY)
    followView3d(map)
    // Clicking a group of sites (a numbered disc) zooms in on it.
    clickRouter.registerHandler(
      primaryLayers()
        .filter((layer) => 'source' in layer && layer.source === 'sites' && layer.id.endsWith('_group'))
        .map((layer) => layer.id),
      (feature) => {
        const [lng, lat] = (feature.geometry as GeoJSON.Point).coordinates
        map.easeTo({ center: [lng, lat], zoom: Math.min(map.getZoom() + 2, 14) })
      }
    )
  },

  // One section per category, a row per kind; and Oil & Natural Gas's facilities.
  key: async () => [
    ...Object.keys(site_kinds).map((category): KeySection => ({
      title: site_category_label(category),
      // Its rows go in upstream's section of that name.
      ...(category in LAYER_IDS && { appendTo: site_category_label(category) }),
      rows: key_kinds(category).map((kind): KeyRow => {
        const label = site_kind_label(kind)
        const [icon, ...with_it] = key_icons(kind)
        const sprite = <KeySprite name={icon} size={20} />
        // One icon: a plain string (the browser remembers rows by their spec).
        const hide = { icon: with_it.length ? [icon, ...with_it] : icon }
        return HIDDEN_AT_FIRST.includes(kind)
          ? [label, sprite, hide, { hiddenAtFirst: true }]
          : [label, sprite, hide]
      })
    })),
    facilityKey()
  ],

  popup: {
    // Shown as the title and "Type" instead; id is the tile's, count only on groups;
    // a part's what it is goes in its title.
    hiddenKeys: [
      'id',
      'category',
      'importance',
      'count',
      'count_label',
      'kinds',
      'part',
      'part_what',
      'own_id',
      'power_plant'
    ],
    renderKey: (key, value) => {
      if (key == 'kind') return <DetailsLine label={t('info.type')} value={site_kind_label(String(value))} />
      if (key == 'content')
        return <DetailsLine label={t('sites.tank.content', 'Contents')} value={contentLabel(String(value))} />
      if (key == 'site_note')
        return <DetailsLine label={t('sites.note.label', 'Note')} value={siteNote(String(value))} />
      // The reason written by hand, or the rule: a site has one of them.
      if (key == 'site_why' || key == 'site_basis')
        return (
          <DetailsLine
            label={t('sites.why', 'Why this type')}
            value={key == 'site_why' ? String(value) : basisLabel(String(value))}
          />
        )
      if (key == 'base_name')
        return <DetailsLine label={t('sites.part.of', 'Part of')} value={String(value)} />
      if (key == 'parts')
        return <DetailsLine label={t('sites.parts', 'Parts')} value={partsSummary(String(value))} />
      return undefined
    },
    title: siteTitle
  },

  searchDescription: (result) => {
    if (result.type !== 'feature') return undefined
    const town = result.town ? `, ${result.town}` : ''
    if (result.source === 'site' && result.kind) return site_kind_label(result.kind) + town
    if (result.kind === 'official_doubt') return doubtfulLabel(result.subtype ?? '') + town
    return undefined
  }
}

/** An unnamed site's title: what a base's part is (a bunker), else its kind. */
function siteTitle(feature: MapGeoJSONFeature): string | undefined {
  if (feature.source !== 'sites') return undefined
  const { kind, part, part_what } = feature.properties
  if (part === 'building' || part === 'zone') return partLabel(String(part_what ?? kind), part)
  return site_kind_label(kind)
}

export default sites
