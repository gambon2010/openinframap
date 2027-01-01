// Fork: shops, restaurants, services, hotels and leisure on the map (docs/plans/archive/
// place-cards.md), from OpenStreetMap: a sign each in its family's colour, a card with open
// or closed. An entry of Data layers, off at first. What Critical sites draws already
// (pharmacies, town halls...) isn't among them (schema/fork/poi.sql).
import { Layer, LayerGroup } from '@russss/maplibregl-layer-switcher'
import { OIM_ATTRIBUTION, OIM_TILES } from '../../config.ts'
import { t } from '../../core/i18n.ts'
import type { ForkModule, KeyRow } from '../../types.ts'
import { KeySprite } from '../../ui/key/key-data.tsx'
import { useChanges } from '../../ui/react/use-changes.ts'
import { shopCard, shopTitle } from './card.tsx'
import { shopLayers } from './layers.ts'
import { OpenNow } from './open-now.ts'
import {
  FAMILIES,
  type Family,
  SHOPS_LAYER,
  SHOPS_MAX_ZOOM,
  SHOPS_MIN_ZOOM,
  SHOPS_SOURCE,
  SHOPS_SWITCHER_ID,
  signOf,
  signsOf
} from './shops.constants.ts'

const openNow = new OpenNow()

/** The entry's name: its key section is named alike, to unfold under it. */
const entryName = () => t('layers.shops', 'Shops and services')

function keyRow(family: Family): KeyRow {
  const labels: Record<Family, string> = {
    food: t('shops.family.food', 'Food shops'),
    eat: t('shops.family.eat', 'Eating and drinking'),
    shop: t('shops.family.shop', 'Other shops'),
    service: t('shops.family.service', 'Services'),
    stay: t('shops.family.stay', 'Hotels and campsites'),
    leisure: t('shops.family.leisure', 'Leisure and culture')
  }
  return [labels[family], <KeySprite name={signOf(family)} size={20} />, { icon: signsOf(family) }]
}

/** Over the families: only the places known to be open. */
function OpenNowTick() {
  useChanges(openNow)
  return (
    <label className="oim-dl-label">
      <input
        type="checkbox"
        checked={openNow.on}
        onChange={(event) => openNow.toggle(event.target.checked)}
      />
      {t('shops.open-now', 'Open now (where the hours are known)')}
    </label>
  )
}

const shops: ForkModule = {
  sources: () => ({
    [SHOPS_SOURCE]: {
      type: 'vector',
      tiles: [`${OIM_TILES}/shops/{z}/{x}/{y}.pbf`],
      minzoom: SHOPS_MIN_ZOOM,
      maxzoom: SHOPS_MAX_ZOOM,
      attribution: OIM_ATTRIBUTION
    }
  }),

  layers: shopLayers,

  switcherGroups: () => [
    new LayerGroup(t('layers.places', 'Places'), [
      new Layer(SHOPS_SWITCHER_ID, entryName(), SHOPS_LAYER, false)
    ])
  ],

  init: ({ map }) => openNow.watch(map),

  key: async () => [{ title: entryName(), rows: FAMILIES.map(keyRow), filter: <OpenNowTick /> }],

  popup: { card: shopCard, title: shopTitle }
}

export default shops
