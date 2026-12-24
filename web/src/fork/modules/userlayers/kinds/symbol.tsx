// Fork: a MIL-STD-2525C symbol (a unit, equipment, an installation...), drawn with
// its labels by @syncpoint/signs.
import { t } from '../../../core/i18n.ts'
import { modifiersToDraw } from '../model/fields.ts'
import { getLabelLevel, ratio, symbolImage, symbolImageName } from '../map/symbols.ts'
import { symbolName } from '../model/catalogue.ts'
import { symbolKind } from '../model/sidc.ts'
import { SymbolPicture } from '../ui/symbol-picture.tsx'
import { ItemKind } from './types.ts'

/** Its picture's size in the list, and what stands for one that can't be drawn. */
const LIST_SYMBOL = 12
const NO_PICTURE = '⬚'

export const symbol: ItemKind = {
  id: 'symbol',
  noun: () => t('userlayers.kind.symbol', 'symbol'),
  what: ({ properties: p }) => symbolName(p.sidc ?? '') ?? p.sidc ?? '',
  military: true,
  drawn: 'standard',
  icon: (p) => (p.sidc ? symbolImageName(p.sidc, modifiersToDraw(p.modifiers, getLabelLevel())) : null),
  images: {
    // milsym:<code>[|<modifiers as JSON>]
    prefix: 'milsym',
    make: async (value) => {
      const [sidc, modifiers] = value.split(/\|(.*)/s)
      return { data: await symbolImage(sidc, modifiers ? JSON.parse(modifiers) : {}), pixelRatio: ratio }
    }
  },
  thumbnail: ({ properties: p }) =>
    p.sidc ? <SymbolPicture sidc={p.sidc} size={LIST_SYMBOL} instead={NO_PICTURE} /> : NO_PICTURE,
  sized: true,
  filters: (p) => (p.sidc && symbolKind(p.sidc) === 'unit' ? ['units'] : [])
}
