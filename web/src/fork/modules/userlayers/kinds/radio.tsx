// Fork: a radio: where it's heard is computed and drawn from its settings (radio/), which
// are all it keeps: another computer computes its own picture.
import { t } from '../../../core/i18n.ts'
import { ratio, radioImage } from '../map/symbols.ts'
import { DEFAULT_COLOR } from '../model/model.ts'
import { RadioCard } from '../radio/radio-card.tsx'
import { presetName, radioSettingsOf } from '../radio/settings.ts'
import { LIST_ICON, ToolIcon } from '../ui/tool-icons.tsx'
import type { ItemKind } from './types.ts'

export const radio: ItemKind = {
  id: 'radio',
  noun: () => t('userlayers.kind.radio', 'radio'),
  what: ({ properties }) => presetName(radioSettingsOf(properties.radio).preset),
  drawn: 'standard',
  icon: (p) => `user-radio:${p.color ?? DEFAULT_COLOR}`,
  images: {
    prefix: 'user-radio',
    make: async (colour) => ({ data: await radioImage(colour), pixelRatio: ratio })
  },
  thumbnail: () => <ToolIcon id="radio" size={LIST_ICON} />,
  sized: true,
  coloured: () => true,
  filters: () => ['graphics'],
  card: (item, update) => <RadioCard item={item} update={update} />
}
