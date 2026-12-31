// Fork: data from outside OpenStreetMap (scripts/extra_data.py, schema/fork/extra.sql,
// Tegola's "extra" map): French distribution networks, biomethane injection
// points, classified installations (ICPE). One fork module.
import { t } from '../../core/i18n.ts'
import { Layer, LayerGroup } from '@russss/maplibregl-layer-switcher'
import type { BackendSearchResult, ForkModule } from '../../types.ts'
import { EXTRA_LINES_TILES, OIM_TILES } from '../../config.ts'
import { EXTRA_LINES_SOURCE, RADIO_PREFIX, RADIO_SWITCHER_ID } from './extra.constants.ts'
import { KeySprite } from '../../ui/key/key-data.tsx'
import { extraCard, extraTitle } from './card.tsx'
import layers, { icpe_colours, icpe_category_label } from './style.ts'
import { addDetailsExtra } from '../../ui/details.tsx'
import { RegisterEntries } from './register.tsx'
import { followCategories } from './follow.ts'
import { companyDescription } from './company.ts'
import { radioLayers, radio_colours, radio_service_label } from './radio.ts'

/** The dots of the most dangerous sites: a dark edge. */
const SEVESO_EDGE = '#3E2723'

const extra: ForkModule = {
  sources: () => ({
    // Its licence (Licence Ouverte for the French networks) requires naming the source.
    extra: {
      type: 'vector',
      tiles: [`${OIM_TILES}/extra/{z}/{x}/{y}.pbf`],
      // Sites (e.g. biomethane injection points) from zoom 5; substations from 13.
      minzoom: 5,
      maxzoom: 17,
      attribution:
        'Electricity and gas networks: <a href="https://opendata.agenceore.fr">Agence ORE</a> and network operators; classified installations: <a href="https://www.georisques.gouv.fr">Géorisques</a>; radio sites: <a href="https://www.anfr.fr">ANFR</a> (Licence Ouverte); amateur repeaters: <a href="https://www.r-e-f.org">REF</a>'
    },
    // Agence ORE's lines and pipes: too many for the tile server, from their own tile
    // file (zooms 10 to 14, drawn larger beyond). Attributed with the source above.
    [EXTRA_LINES_SOURCE]: {
      type: 'vector',
      tiles: [EXTRA_LINES_TILES],
      minzoom: 10,
      maxzoom: 14
    }
  }),

  layers: () => [...layers(), ...radioLayers()],

  switcherGroups: () => [
    // With the critical sites (groups of the same name are one: fork/index.ts). The
    // distribution and gas networks have no entry: they follow Power and Oil & gas
    // (follow.ts).
    new LayerGroup(t('layers.sites', 'Critical sites'), [
      new Layer('Z', t('layers.extra-icpe', 'Classified installations (ICPE)'), 'extra_icpe', false)
    ]),
    // With Power, Telecoms... (the same group as upstream's: fork/index.ts merges them).
    new LayerGroup(t('layers.infrastructure'), [
      new Layer(RADIO_SWITCHER_ID, t('layers.extra-radio', 'Radio sites (ANFR)'), RADIO_PREFIX, false)
    ])
  ],

  init: ({ map }) => {
    followCategories(map)
    addDetailsExtra('section', RegisterEntries)
  },

  key: async () => [
    // Shown with the gas network.
    {
      title: t('key.gas', 'Gas'),
      appendTo: t('key.gas', 'Gas'),
      rows: [
        [
          t('extra.biomethane', 'Biomethane injection point'),
          <KeySprite name="biomethane_injection" />,
          { icon: 'biomethane_injection' }
        ]
      ]
    },
    {
      title: t('layers.extra-radio', 'Radio sites (ANFR)'),
      rows: Object.entries(radio_colours).map(([service, colour]) => [
        radio_service_label(service),
        <Dot colour={colour} />,
        { colour, types: ['circle'] }
      ])
    },
    {
      title: t('layers.extra-icpe', 'Classified installations (ICPE)'),
      rows: Object.entries(icpe_colours).map(([category, colour]) => [
        icpe_category_label(category),
        <Dot colour={colour} border={category.startsWith('seveso') ? SEVESO_EDGE : undefined} />,
        { colour, types: ['circle'] }
      ])
    }
  ],

  popup: {
    card: extraCard,
    title: extraTitle
  },

  searchDescription: (result) => {
    if (result.type !== 'feature') return undefined
    if (result.kind === 'radio_site') return radioDescription(result)
    if (result.kind === 'company') return companyDescription(result)
    return undefined
  }
}

/** A radio site found by its ANFR number, or near a place: what it's for, whose, where. */
function radioDescription(result: BackendSearchResult): string {
  return [radio_service_label(result.subtype ?? 'other'), result.operator, result.town]
    .filter(Boolean)
    .join(', ')
}

/** A dot of the map's, in the key. */
function Dot({ colour, border = '#fff' }: { colour: string; border?: string }) {
  return <span className="oim-key-dot" style={{ background: colour, border: `1px solid ${border}` }} />
}

export default extra
