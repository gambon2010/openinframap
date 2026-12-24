// Fork: the page's layout around upstream's controls. No header: upstream's title
// and links (about, stats, a paid export) go; "About this map" is in the map's
// credits (© OpenStreetMap…, bottom right), Settings is a gear among the map's
// buttons (ui/settings.tsx, where modules add sections), with print and your
// account. Upstream's layer list and key are one panel, Data layers
// (ui/data-layers.tsx), docked on the right (ui/dock.tsx), with one look for all
// panels (ui/panel.css); the search box is at the top left (search-bar.ts).
import { t } from '../../core/i18n.ts'
import { Map } from 'maplibre-gl'
import { ForkModule } from '../../types.ts'
import { DataLayers, type Switcher, switcherChanges } from '../../ui/data-layers.tsx'
import { dockPanel } from '../../ui/dock.tsx'
import { fadeSwitcher } from '../../ui/fade.ts'
import { LayersIcon } from '../../ui/icons.tsx'
import { slotIn } from '../../ui/react/mount.tsx'
import { addSettings } from '../../ui/settings.tsx'
import { moveSearchToTopBar } from './search-bar.ts'
import { aboutInCredits } from './about.ts'

const ui: ForkModule = {
  init: ({ map, layerSwitcher }) => {
    // The header: its statistics (OpenStreetMap's completeness by country, for its
    // contributors) and paid online export don't fit this map, and the rest moved.
    document.querySelector('header')?.remove()
    aboutInCredits(map)

    dockDataLayers(map, layerSwitcher as unknown as Switcher)

    // Ticking an entry fades its layers in, unticking fades them out (ui/fade.ts).
    fadeSwitcher(map, layerSwitcher as unknown as Parameters<typeof fadeSwitcher>[1])

    addSettings(map)
    moveSearchToTopBar(map)

    // For browser tests (development server only).
    if (import.meta.env.DEV) (window as unknown as { oimMap: Map }).oimMap = map
  }
}

/** Data layers: upstream's layer list and key in one docked panel (ui/data-layers.tsx),
 * opened with upstream's Layers button; its Key button goes. */
function dockDataLayers(map: Map, switcher: Switcher) {
  const container = map.getContainer()
  container.querySelector('.oim-key-control')?.closest('.maplibregl-ctrl')?.remove()
  const button = container.querySelector<HTMLElement>('.layer-switcher-button')
  if (!button) return
  // The fork's own icon (ui/icons.tsx), not the package's squares (ui/panel.css).
  slotIn(button, <LayersIcon />)
  button.onmouseover = null
  button.title = t('data-layers.title', 'Data layers')
  button.setAttribute('aria-label', button.title)
  const switched = switcherChanges(switcher)
  dockPanel(map, button, ({ onClose }) => (
    <DataLayers map={map} switcher={switcher} switched={switched} onClose={onClose} />
  ))
}

export default ui
