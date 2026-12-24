// Fork: a picture uploaded to the backend, placed on the map.
import { LIST_ICON, ToolIcon } from '../ui/tool-icons.tsx'
import { t } from '../../../core/i18n.ts'
import { imageUrl } from '../state/api.ts'
import { pictureImage } from '../map/symbols.ts'
import { ItemKind } from './types.ts'

export const image: ItemKind = {
  id: 'image',
  noun: () => t('userlayers.kind.image', 'picture'),
  what: () => t('userlayers.what.image', 'Picture'),
  drawn: 'standard',
  icon: (p) => (p.image ? `userimg:${p.image}` : null),
  images: {
    prefix: 'userimg',
    make: async (id) => {
      const { image, pixelRatio } = await pictureImage(id)
      return { data: image, pixelRatio }
    }
  },
  thumbnail: ({ properties: p }) =>
    p.image ? <img src={imageUrl(p.image)} alt="" /> : <ToolIcon id="image" size={LIST_ICON} />,
  sized: true,
  filters: () => ['pictures']
}
