// Fork: France's radio sites (the ANFR's installations over 5 W: scripts/extradata/
// anfr.py, Tegola's extra_radio_site), a support each, coloured by what its
// transmitters are for (its most telling service): radio networks, where repeaters
// are (PMR, TETRA), broadcasting, railway radio, maritime, aviation, radars,
// satellites, radio links, mobile networks. Their own entry under Infrastructure.
import type { ExpressionSpecification } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import type { DetailsRow } from '../../ui/details.tsx'
import { interpolate, zoom } from '../../../style/stylehelpers.ts'
import type { LayerSpecificationWithZIndex } from '../../../style/types.ts'
import { text_paint, font } from '../../../style/common.ts'
import { RADIO_LAYER, RADIO_LABEL_LAYER } from './extra.constants.ts'

/** Each service's colour (the key's too; none another layer of the key uses). */
export const radio_colours: { [service: string]: string } = {
  radio_network: '#D81B60',
  broadcast: '#8E24AA',
  railway: '#5D4037',
  maritime: '#0277BD',
  aviation: '#00838F',
  radar: '#F9A825',
  satellite: '#3949AB',
  link: '#78909C',
  mobile: '#9E9E9E',
  other: '#BDBDBD'
}

export function radio_service_label(service: string): string {
  return (
    {
      radio_network: t('extra.radio.network', 'Radio network, repeater (PMR, TETRA)'),
      broadcast: t('extra.radio.broadcast', 'Broadcasting (radio, television)'),
      railway: t('extra.radio.railway', 'Railway radio (GSM-R)'),
      maritime: t('extra.radio.maritime', 'Maritime radio'),
      aviation: t('extra.radio.aviation', 'Aviation radio, beacon'),
      radar: t('extra.radio.radar', 'Radar'),
      satellite: t('extra.radio.satellite', 'Satellite station'),
      link: t('extra.radio.link', 'Radio link'),
      mobile: t('extra.radio.mobile', 'Mobile network'),
      other: t('extra.radio.other', 'Other radio site')
    }[service] || service
  )
}

const radio_colour = [
  'match',
  ['get', 'service'],
  ...Object.entries(radio_colours).flat(),
  radio_colours.other
] as unknown as ExpressionSpecification

// The services few sites have, drawn above and larger than the mobile networks' and
// radio links' (most of them).
const rare: ExpressionSpecification = [
  '!',
  ['in', ['get', 'service'], ['literal', ['mobile', 'link', 'other']]]
]

export function radioLayers(): LayerSpecificationWithZIndex[] {
  return [
    {
      id: RADIO_LAYER,
      zorder: 164,
      minzoom: 8,
      source: 'extra',
      'source-layer': 'extra_radio_site',
      type: 'circle',
      layout: { 'circle-sort-key': ['case', rare, 1, 0] },
      paint: {
        'circle-color': radio_colour,
        'circle-radius': interpolate(zoom, [
          [8, ['case', rare, 2, 1]],
          [12, ['case', rare, 4, 2.5]],
          [16, ['case', rare, 7, 5]]
        ]),
        'circle-stroke-color': '#FFFFFF',
        'circle-stroke-width': interpolate(zoom, [
          [8, 0.3],
          [14, 1]
        ])
      }
    },
    {
      id: RADIO_LABEL_LAYER,
      zorder: 165,
      minzoom: 14,
      source: 'extra',
      'source-layer': 'extra_radio_site',
      filter: rare,
      type: 'symbol',
      paint: text_paint,
      layout: {
        'text-field': ['get', 'operators'],
        'text-font': font,
        'text-size': 10,
        'text-offset': [0, 1.1],
        'text-anchor': 'top',
        'text-optional': true
      }
    }
  ]
}

/** A radio site's card: its title, and its rows (the extra module adds the source). */
export function radioTitle(p: { [key: string]: unknown }): string {
  return radio_service_label(String(p.service ?? 'other'))
}

export function radioRows(p: { [key: string]: unknown }): DetailsRow[] {
  const services = String(p.services ?? '')
    .split(',')
    .filter(Boolean)
    .map(radio_service_label)
  return [
    [t('extra.radio.services', 'Used for'), services.length > 1 ? services.join(', ') : null],
    [t('extra.radio.systems', 'Systems'), p.systems ? String(p.systems) : null],
    [t('info.operator'), p.operators ? String(p.operators) : null],
    [t('extra.radio.nature', 'Structure'), p.nature ? String(p.nature) : null],
    [t('extra.radio.height', 'Height'), p.height ? `${Math.round(Number(p.height))} m` : null],
    [t('extra.radio.address', 'Address'), p.address ? String(p.address) : null],
    [
      t('extra.radio.numbers', 'ANFR numbers'),
      t('extra.radio.numbers-value', 'support {{support}}, stations {{stations}}', {
        support: p.support,
        stations: p.stations
      })
    ]
  ]
}
