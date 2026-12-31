// Fork: the map sources (background map tiles, Photon, the wiki) as a section of the
// Settings window, near its end (map-sources.tsx); place names when zoomed in
// (labels.ts); the background map's colours (palette.ts).
import type { ForkModule } from '../../types.ts'
import { checkWiki } from '../../services/wiki.ts'
import { addSettingsSection } from '../../ui/settings.tsx'
import { placeLabelZooms } from './labels.ts'
import { MapSources } from './map-sources.tsx'
import { backgroundPalette } from './palette.ts'
import { watchBasemap } from './sources.tsx'

/** Its section's place in Settings. */
const SETTINGS_ORDER = 100

const mapSources: ForkModule = {
  init: ({ map }) => {
    placeLabelZooms(map)
    backgroundPalette(map)
    watchBasemap(map)
    void checkWiki()
    addSettingsSection({ content: <MapSources map={map} />, order: SETTINGS_ORDER })
  }
}

export default mapSources
