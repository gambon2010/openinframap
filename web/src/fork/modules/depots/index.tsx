// Fork: depots and warehouses, by what they're used for (docs/plans/archive/depots.md):
// France's large warehouses, from the ICPE register and what else says what is in them.
// An entry of Data layers' Critical sites, off at first.
import { Layer, LayerGroup } from '@russss/maplibregl-layer-switcher'
import { OIM_TILES } from '../../config.ts'
import { t } from '../../core/i18n.ts'
import type { BackendSearchResult, ForkModule, KeyRow } from '../../types.ts'
import { KeySprite } from '../../ui/key/key-data.tsx'
import { depotCard, depotTitle } from './card.tsx'
import {
  DEPOTS_LAYER,
  DEPOTS_MIN_ZOOM,
  DEPOTS_SOURCE,
  DEPOTS_SWITCHER_ID,
  HIDDEN_AT_FIRST,
  USES,
  iconOf
} from './depots.constants.ts'
import { depotLayers } from './layers.ts'
import { labelOfUse } from './words.ts'

/** The entry's name: its key section is named alike, to unfold under it. */
const entryName = () => t('layers.depots', 'Depots and warehouses')

function keyRow(use: string): KeyRow {
  const icon = iconOf(use)
  const swatch = <KeySprite name={icon} size={20} />
  return use === HIDDEN_AT_FIRST
    ? [labelOfUse(use), swatch, { icon }, { hiddenAtFirst: true }]
    : [labelOfUse(use), swatch, { icon }]
}

const depots: ForkModule = {
  sources: () => ({
    [DEPOTS_SOURCE]: {
      type: 'vector',
      tiles: [`${OIM_TILES}/depots/{z}/{x}/{y}.pbf`],
      minzoom: DEPOTS_MIN_ZOOM,
      maxzoom: 17,
      attribution:
        'Warehouses: <a href="https://www.georisques.gouv.fr">Géorisques</a>, <a href="https://www.insee.fr">INSEE</a>, <a href="https://agriculture.gouv.fr">DGAL</a> (Licence Ouverte)'
    }
  }),

  layers: depotLayers,

  switcherGroups: () => [
    // With the critical sites (groups of the same name are one: fork/index.ts).
    new LayerGroup(t('layers.sites', 'Critical sites'), [
      new Layer(DEPOTS_SWITCHER_ID, entryName(), DEPOTS_LAYER, false)
    ])
  ],

  key: async () => [{ title: entryName(), rows: USES.map(keyRow) }],

  popup: { card: depotCard, title: depotTitle },

  searchDescription: (result) =>
    result.type === 'feature' && result.kind === 'depot' ? foundDepot(result) : undefined
}

/** A depot found by who is there: "Depot: clothes, shoes, textiles (PROLOGIS), Moissy". */
function foundDepot({ subtype, operator, town }: BackendSearchResult): string {
  const what = t('depots.found', 'Depot: {{use}}', { use: labelOfUse(subtype ?? 'unknown') })
  return [operator ? `${what} (${operator})` : what, town].filter(Boolean).join(', ')
}

export default depots
