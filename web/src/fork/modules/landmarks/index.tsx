// Fork: landmarks to find your way by (docs/plans/archive/landmarks.md): peaks and
// passes with their altitude, what stands 50 m or more, amateur radio repeaters. A group
// of Data layers, off at first: they're for when one needs them.
import { Layer, LayerGroup } from '@russss/maplibregl-layer-switcher'
import { t } from '../../core/i18n.ts'
import { OIM_ATTRIBUTION, OIM_TILES } from '../../config.ts'
import type { ForkModule, KeyRow } from '../../types.ts'
import { KeySprite } from '../../ui/key/key-data.tsx'
import { kindLabel, landmarkCard, landmarkTitle } from './card.tsx'
import {
  HEIGHT_KINDS,
  LANDMARKS_MIN_ZOOM,
  LANDMARKS_SOURCE,
  PEAKS_LAYER,
  PEAKS_SWITCHER_ID,
  REPEATERS_LAYER,
  REPEATERS_SWITCHER_ID,
  REPEATER_ICON,
  REPEATER_OFF_ICON,
  TOWERS_LAYER,
  TOWERS_SWITCHER_ID,
  TOWER_KINDS,
  iconOf
} from './landmarks.constants.ts'
import { landmarkLayers } from './layers.ts'

/** The entries' names: their key sections are named alike, to unfold under them. */
const entryNames = () => ({
  peaks: t('layers.peaks', 'Peaks and passes'),
  towers: t('layers.tall-towers', 'Tall towers (50 m or more)'),
  repeaters: t('layers.repeaters', 'Amateur radio repeaters')
})

const keyRow = (label: string, icon: string, options?: KeyRow[3]): KeyRow => [
  label,
  <KeySprite name={icon} size={20} />,
  { icon },
  options
]
const kindRow = (kind: string) => keyRow(kindLabel(kind), iconOf(kind))

const landmarks: ForkModule = {
  sources: () => ({
    [LANDMARKS_SOURCE]: {
      type: 'vector',
      tiles: [`${OIM_TILES}/landmarks/{z}/{x}/{y}.pbf`],
      minzoom: LANDMARKS_MIN_ZOOM,
      maxzoom: 17,
      attribution: OIM_ATTRIBUTION
    }
  }),

  layers: landmarkLayers,

  switcherGroups: () => {
    const names = entryNames()
    return [
      new LayerGroup(t('layers.landmarks', 'Landmarks'), [
        new Layer(PEAKS_SWITCHER_ID, names.peaks, PEAKS_LAYER, false),
        new Layer(TOWERS_SWITCHER_ID, names.towers, TOWERS_LAYER, false),
        new Layer(REPEATERS_SWITCHER_ID, names.repeaters, REPEATERS_LAYER, false)
      ])
    ]
  },

  key: async () => {
    const names = entryNames()
    return [
      { title: names.peaks, rows: HEIGHT_KINDS.map(kindRow) },
      { title: names.towers, rows: TOWER_KINDS.map(kindRow) },
      {
        title: names.repeaters,
        rows: [
          keyRow(t('landmarks.repeater-on', 'On the air'), REPEATER_ICON),
          keyRow(t('landmarks.repeater-off', 'Off the air'), REPEATER_OFF_ICON, { hiddenAtFirst: true })
        ]
      }
    ]
  },

  popup: { card: landmarkCard, title: landmarkTitle }
}

export default landmarks
